"""Tests for the sidecar's RLM loop and snippet runner.

Run with: python3 -m unittest discover -p "test_*.py" (from this directory)
"""

import json
import subprocess
import sys
import unittest

try:
    import main
except ImportError:  # package import when discovered from the repo root
    from sidecar import main


class FakeLlm:
    """Scripts model replies and records what it was shown."""

    def __init__(self, replies):
        self.replies = list(replies)
        self.seen = []

    def __call__(self, messages):
        self.seen.append([dict(message) for message in messages])
        reply = self.replies.pop(0)
        if isinstance(reply, Exception):
            raise reply
        return reply


def collect_steps():
    steps = []
    return steps, lambda index, code, output: steps.append((index, code, output))


class LoopTests(unittest.TestCase):
    def test_final_without_code(self):
        llm = FakeLlm(["FINAL: forty-two"])
        steps, emit = collect_steps()
        answer = main.rlm_loop("meaning?", None, llm, emit)
        self.assertEqual(answer, "forty-two")
        self.assertEqual(steps, [])

    def test_code_then_final(self):
        llm = FakeLlm(
            [
                "```python\nprint(DATA[:5])\n```",
                "FINAL: it starts with Hello",
            ]
        )
        steps, emit = collect_steps()
        answer = main.rlm_loop("start?", "Hello world", llm, emit)
        self.assertEqual(answer, "it starts with Hello")
        self.assertEqual(len(steps), 1)
        index, code, output = steps[0]
        self.assertEqual(index, 0)
        self.assertIn("print(DATA[:5])", code)
        self.assertEqual(output.strip(), "Hello")
        # The output reached the model on the next turn.
        second_turn = llm.seen[1]
        self.assertIn("Hello", second_turn[-1]["content"])

    def test_invalid_reply_is_reported_and_recovers(self):
        llm = FakeLlm(["no code here", "FINAL: recovered"])
        steps, emit = collect_steps()
        answer = main.rlm_loop("q?", None, llm, emit)
        self.assertEqual(answer, "recovered")
        self.assertIsNone(steps[0][1])
        self.assertIn("neither", steps[0][2])

    def test_too_many_steps(self):
        llm = FakeLlm(["```python\nprint(1)\n```"] * 20)
        steps, emit = collect_steps()
        with self.assertRaises(main.TooManySteps):
            main.rlm_loop("q?", None, llm, emit)
        self.assertEqual(len(steps), main.MAX_ITERATIONS)

    def test_llm_error_propagates_with_code(self):
        llm = FakeLlm([main.LlmError("rate_limited")])
        steps, emit = collect_steps()
        with self.assertRaises(main.LlmError) as caught:
            main.rlm_loop("q?", None, llm, emit)
        self.assertEqual(caught.exception.code, "rate_limited")


class SnippetTests(unittest.TestCase):
    def namespace(self, text=""):
        return {
            "__builtins__": main.safe_builtins(),
            "DATA": text,
            "DATA_LINES": text.split("\n"),
            "re": main.re,
        }

    def test_error_comes_back_as_text(self):
        output = main.run_snippet("print(1 / 0)", self.namespace())
        self.assertIn("ZeroDivisionError", output)

    def test_imports_are_blocked(self):
        output = main.run_snippet("import os", self.namespace())
        self.assertIn("Error", output)
        output = main.run_snippet("open('main.py')", self.namespace())
        self.assertIn("NameError", output)

    def test_output_is_capped(self):
        output = main.run_snippet("print('x' * 20000)", self.namespace())
        self.assertLessEqual(len(output), main.MAX_OUTPUT_CHARS + 30)
        self.assertIn("truncated", output)

    def test_step_budget_stops_runaway_code(self):
        code = "total = 0\nwhile True:\n    total += 1\n"
        output = main.run_snippet(code, self.namespace())
        self.assertIn("too many steps", output)

    def test_namespace_is_not_shared_between_runs(self):
        first = self.namespace()
        main.run_snippet("marker = 41", first)
        self.assertEqual(first["marker"], 41)
        second = self.namespace()
        output = main.run_snippet("print(marker)", second)
        self.assertIn("NameError", output)


class ParseReplyTests(unittest.TestCase):
    def test_code_block(self):
        kind, payload = main.parse_reply("try:\n```python\nprint(1)\n```\n")
        self.assertEqual(kind, "code")
        self.assertEqual(payload, "print(1)")

    def test_final_line(self):
        kind, payload = main.parse_reply("thinking\nFINAL: done now")
        self.assertEqual(kind, "final")
        self.assertEqual(payload, "done now")

    def test_invalid(self):
        kind, _payload = main.parse_reply("just prose")
        self.assertEqual(kind, "invalid")


class ProtocolTests(unittest.TestCase):
    def test_ping_over_real_stdio(self):
        proc = subprocess.Popen(
            [sys.executable, main.__file__],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            text=True,
        )
        try:
            proc.stdin.write(json.dumps({"id": 1, "method": "ping"}) + "\n")
            proc.stdin.flush()
            line = proc.stdout.readline()
            reply = json.loads(line)
            self.assertEqual(reply["id"], 1)
            self.assertTrue(reply["result"]["pong"])
            self.assertEqual(reply["result"]["version"], main.PROTOCOL_VERSION)
        finally:
            proc.stdin.close()
            proc.wait(timeout=10)


if __name__ == "__main__":
    unittest.main()
