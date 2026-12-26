use super::*;
use std::time::{Duration, Instant};

fn script_path() -> String {
    format!("{}/../sidecar/main.py", env!("CARGO_MANIFEST_DIR"))
}

fn recording_sink() -> (
    StepSink,
    Arc<Mutex<Vec<(u64, u32, Option<String>, String)>>>,
) {
    let steps = Arc::new(Mutex::new(Vec::new()));
    let recorded = Arc::clone(&steps);
    let sink: StepSink = Arc::new(move |job, index, code, output| {
        recorded.lock().unwrap().push((job, index, code, output));
    });
    (sink, steps)
}

fn wait_until(mut condition: impl FnMut() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(15);
    while !condition() {
        assert!(Instant::now() < deadline, "condition never became true");
        thread::sleep(Duration::from_millis(10));
    }
}

#[test]
fn a_job_runs_through_the_real_sidecar() {
    let calls = Arc::new(AtomicU64::new(0));
    let counted = Arc::clone(&calls);
    let llm: LlmHandler = Arc::new(move |_model, _messages| {
        if counted.fetch_add(1, Ordering::SeqCst) == 0 {
            Ok("```python\nprint(DATA[:5])\n```".to_owned())
        } else {
            Ok("FINAL: the answer".to_owned())
        }
    });
    let (sink, steps) = recording_sink();
    let manager =
        SidecarManager::with_program("python3".into(), Some(script_path()), llm, sink);

    let (_job, receiver) = manager
        .begin_job("What starts it?", Some("Hello world"), "a/free")
        .unwrap();
    assert_eq!(receiver.recv().unwrap(), Ok("the answer".to_owned()));
    manager.end_job();

    let steps = steps.lock().unwrap();
    assert_eq!(steps.len(), 1);
    assert_eq!(steps[0].1, 0);
    assert!(steps[0].2.as_deref().unwrap().contains("print(DATA[:5])"));
    assert_eq!(steps[0].3.trim(), "Hello");
}

#[test]
fn a_missing_program_reports_unavailable() {
    let llm: LlmHandler = Arc::new(|_model, _messages| Err(SidecarError::Unknown));
    let (sink, _steps) = recording_sink();
    let manager = SidecarManager::with_program(
        "/nonexistent/ai-labs-sidecar-xyz".into(),
        None,
        llm,
        sink,
    );

    let status = manager.status();
    assert!(!status.desktop_only);
    assert!(!status.available);
    assert!(matches!(
        manager.begin_job("q?", None, "a/free"),
        Err(SidecarError::SidecarUnavailable)
    ));
}

#[test]
fn a_crashing_sidecar_fails_the_job_and_is_forgotten() {
    let llm: LlmHandler =
        Arc::new(|_model, _messages| Ok("FINAL: never".to_owned()));
    let (sink, _steps) = recording_sink();
    let manager = SidecarManager::with_program(
        "python3".into(),
        Some("import sys; sys.exit(1)".into()),
        llm,
        sink,
    );

    let (_job, receiver) = manager.begin_job("q?", None, "a/free").unwrap();
    assert_eq!(
        receiver.recv().unwrap(),
        Err(SidecarError::SidecarFailed)
    );
    manager.end_job();
    wait_until(|| !manager.status().running);
}

#[test]
fn stopping_a_job_reports_cancelled() {
    let entered = Arc::new(AtomicBool::new(false));
    let (release_tx, release_rx) = mpsc::channel::<()>();
    let release_rx = Arc::new(Mutex::new(release_rx));
    let flagged = Arc::clone(&entered);
    let llm: LlmHandler = Arc::new(move |_model, _messages| {
        flagged.store(true, Ordering::SeqCst);
        let _ = release_rx.lock().unwrap().recv();
        Err(SidecarError::SidecarFailed)
    });
    let (sink, _steps) = recording_sink();
    let manager =
        SidecarManager::with_program("python3".into(), Some(script_path()), llm, sink);

    let (_job, receiver) = manager.begin_job("q?", None, "a/free").unwrap();
    wait_until(|| entered.load(Ordering::SeqCst));
    manager.stop_job();
    assert_eq!(receiver.recv().unwrap(), Err(SidecarError::Cancelled));
    drop(release_tx);
    manager.end_job();
}
