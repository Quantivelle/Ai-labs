#!/usr/bin/env python3
"""Ai-labs desktop sidecar.

Speaks newline-delimited JSON on stdin/stdout with the Rust backend:

    Rust -> sidecar : {"id": N, "method": "ping"}
                      {"id": N, "method": "run_job", "params": {...}}
                      {"call_id": M, "result": {"content": "..."}}
                      {"call_id": M, "error": {"code": "..."}}
    sidecar -> Rust : {"id": N, "result": {...}} / {"id": N, "error": {...}}
                      {"type": "step", "id": N, "index": i, "code": ..., "output": ...}
                      {"type": "llm_request", "call_id": M,
                       "model_id": "...", "messages": [...]}

For a run_job the sidecar hosts an RLM loop: the document sits in a
Python variable (DATA), the model (reached through Rust, so the API
key never enters this process) replies with either a Python snippet
to explore the data or a FINAL answer. Snippets run with restricted
builtins, a line-step budget and capped output. Standard library
only, so the program is easy to freeze into one binary.
"""

import collections
import io
import json
import math
import queue
import re
import sys
import threading
import traceback

PROTOCOL_VERSION = "1"
MAX_ITERATIONS = 10
MAX_OUTPUT_CHARS = 8_000
STEP_LINE_BUDGET = 200_000

SYSTEM_PROMPT = (
    "You solve tasks by exploring data with Python. The variable DATA "
    "holds the full text to work on as a string, and DATA_LINES holds "
    "its lines. The modules re, collections, json and math are already "
    "imported.\n"
    "To explore, reply with exactly one ```python code block; print "
    "brief findings (counts, matches, excerpts), never the whole text.\n"
    "When you know the answer, reply with a line starting with "
    "\"FINAL:\" followed by the complete answer.\n"
    "Never ask questions and never invent data you have not printed."
)

CODE_BLOCK_RE = re.compile(r"```python[^\n]*\n(.*?)```", re.S)
FINAL_RE = re.compile(r"^FINAL:\s*(.*)$", re.M | re.S)


class StepBudgetExceeded(BaseException):
    """Raised by the tracer when a snippet runs too many lines."""


class LlmError(Exception):
    """A model call failed; `code` is a plain snake_case reason."""

    def __init__(self, code):
        super().__init__(code)
        self.code = code


class TooManySteps(Exception):
    """The loop used every iteration without reaching FINAL."""


def safe_builtins():
    """The subset of builtins model-written code may use."""
    import builtins

    names = [
        "abs", "all", "any", "bool", "chr", "dict", "divmod", "enumerate",
        "filter", "float", "int", "len", "list", "map", "max", "min",
        "ord", "print", "range", "repr", "reversed", "round", "set",
        "slice", "sorted", "str", "sum", "tuple", "zip",
    ]
    return {name: getattr(builtins, name) for name in names}


def run_snippet(code, namespace):
    """Run `code` in `namespace`, returning everything it printed.

    Output is capped and a line-step budget stops runaway snippets
    on every platform. Errors come back as text the model can react
    to, the way a REPL would show them.
    """
    buffer = io.StringIO()
    counter = [0]

    def tracer(frame, event, _arg):
        if event == "line":
            counter[0] += 1
            if counter[0] > STEP_LINE_BUDGET:
                raise StepBudgetExceeded()
        return tracer

    previous_stdout = sys.stdout
    try:
        sys.stdout = buffer
        sys.settrace(tracer)
        exec(compile(code, "<model code>", "exec"), namespace)
    except StepBudgetExceeded:
        buffer.write("\n[stopped: the code ran too many steps]")
    except Exception:  # noqa: BLE001 - errors are observations here
        buffer.write("\n" + traceback.format_exc(limit=3).rstrip())
    finally:
        sys.settrace(None)
        sys.stdout = previous_stdout
    output = buffer.getvalue()
    if len(output) > MAX_OUTPUT_CHARS:
        output = output[:MAX_OUTPUT_CHARS] + "\n[output truncated]"
    return output


def parse_reply(text):
    """Classify a model reply: ("code", code), ("final", answer)
    or ("invalid", None)."""
    match = CODE_BLOCK_RE.search(text)
    if match:
        return "code", match.group(1).rstrip()
    match = FINAL_RE.search(text)
    if match:
        return "final", match.group(1).strip()
    return "invalid", None


def rlm_loop(question, text, llm, emit_step):
    """Run one RLM job and return the final answer.

    `llm(messages)` returns the model's text or raises LlmError.
    `emit_step(index, code_or_none, output)` reports each step.
    Raises LlmError or TooManySteps.
    """
    namespace = {
        "__builtins__": safe_builtins(),
        "__name__": "model_code",
        "re": re,
        "collections": collections,
        "json": json,
        "math": math,
        "DATA": text or "",
        "DATA_LINES": (text or "").split("\n"),
    }
    if text:
        opening = (
            f"The question is:\n{question}\n\n"
            f"DATA holds {len(text)} characters of text to explore."
        )
    else:
        opening = (
            f"The question is:\n{question}\n\n"
            "No text is loaded; answer from the question alone."
        )
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {"role": "user", "content": opening},
    ]
    for index in range(MAX_ITERATIONS):
        reply = llm(messages)
        kind, payload = parse_reply(reply)
        if kind == "final":
            return payload
        if kind == "code":
            output = run_snippet(payload, namespace)
            messages.append({"role": "assistant", "content": reply})
            messages.append(
                {
                    "role": "user",
                    "content": (
                        f"Output of your code:\n{output}\n\nReply with "
                        "another python code block to explore further, "
                        "or a FINAL: line with the answer."
                    ),
                }
            )
            emit_step(index, payload, output)
        else:
            note = (
                "That reply was neither a python code block nor a "
                "FINAL: answer. Reply with exactly one of those."
            )
            messages.append({"role": "assistant", "content": reply})
            messages.append({"role": "user", "content": note})
            emit_step(index, None, note)
    raise TooManySteps()


def serve(stdin, stdout):
    """Serve JSON-lines requests until stdin closes."""
    write_lock = threading.Lock()
    requests = queue.Queue()
    pending = {}
    pending_lock = threading.Lock()
    call_counter = [0]

    def send(obj):
        line = json.dumps(obj, ensure_ascii=False)
        with write_lock:
            stdout.write(line + "\n")
            stdout.flush()

    def reader():
        try:
            for line in stdin:
                line = line.strip()
                if not line:
                    continue
                try:
                    obj = json.loads(line)
                except ValueError:
                    continue
                if "call_id" in obj and "method" not in obj:
                    with pending_lock:
                        waiter = pending.pop(obj["call_id"], None)
                    if waiter is not None:
                        waiter.put(obj)
                elif "method" in obj:
                    requests.put(obj)
        finally:
            requests.put(None)
            with pending_lock:
                waiters = list(pending.values())
                pending.clear()
            for waiter in waiters:
                waiter.put(None)

    def llm(model_id, messages):
        with pending_lock:
            call_counter[0] += 1
            call_id = call_counter[0]
            waiter = queue.Queue(maxsize=1)
            pending[call_id] = waiter
        send(
            {
                "type": "llm_request",
                "call_id": call_id,
                "model_id": model_id,
                "messages": messages,
            }
        )
        reply = waiter.get()
        if reply is None:
            raise LlmError("sidecar_failed")
        if "error" in reply:
            code = "unknown"
            if isinstance(reply.get("error"), dict):
                code = reply["error"].get("code") or "unknown"
            raise LlmError(code)
        result = reply.get("result") or {}
        content = result.get("content")
        if not isinstance(content, str):
            raise LlmError("bad_response")
        return content

    threading.Thread(target=reader, daemon=True).start()
    while True:
        request = requests.get()
        if request is None:
            return
        request_id = request.get("id")
        method = request.get("method")
        try:
            if method == "ping":
                send(
                    {
                        "id": request_id,
                        "result": {
                            "pong": True,
                            "version": PROTOCOL_VERSION,
                        },
                    }
                )
            elif method == "run_job":
                params = request.get("params") or {}
                model_id = params.get("model_id") or ""

                def emit_step(index, code, output, _id=request_id):
                    send(
                        {
                            "type": "step",
                            "id": _id,
                            "index": index,
                            "code": code,
                            "output": output,
                        }
                    )

                answer = rlm_loop(
                    params.get("question") or "",
                    params.get("text"),
                    lambda messages: llm(model_id, messages),
                    emit_step,
                )
                send({"id": request_id, "result": {"answer": answer}})
            else:
                send(
                    {
                        "id": request_id,
                        "error": {"code": "bad_request"},
                    }
                )
        except TooManySteps:
            send({"id": request_id, "error": {"code": "too_many_steps"}})
        except LlmError as error:
            send({"id": request_id, "error": {"code": error.code}})
        except BrokenPipeError:
            return
        except Exception:  # noqa: BLE001 - never crash the protocol
            traceback.print_exc(file=sys.stderr)
            try:
                send({"id": request_id, "error": {"code": "sidecar_failed"}})
            except (BrokenPipeError, OSError):
                return


def main():
    serve(sys.stdin, sys.stdout)


if __name__ == "__main__":
    main()
