use std::sync::Arc;

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::documents::MAX_FILE_BYTES;
use crate::sidecar::{SidecarError, SidecarManager, SidecarStatus};

const MAX_QUESTION_CHARS: usize = 4_000;

/// Whether the desktop helper exists and is running. Checking never
/// starts it; it starts lazily with the first job.
#[tauri::command]
pub async fn sidecar_status(app: AppHandle) -> Result<SidecarStatus, SidecarError> {
    Ok(app.state::<Arc<SidecarManager>>().status())
}

/// Starts one step-by-step (RLM) job in the background. Progress and
/// the outcome arrive as `sidecar:step`, `sidecar:done` and
/// `sidecar:error` events; this returns the job id, or starts
/// nothing and says why.
#[tauri::command]
pub async fn run_sidecar_job(
    app: AppHandle,
    question: String,
    text: Option<String>,
    model_id: String,
) -> Result<u64, SidecarError> {
    if question.trim().is_empty()
        || question.chars().count() > MAX_QUESTION_CHARS
        || model_id.trim().is_empty()
    {
        return Err(SidecarError::InvalidInput);
    }
    if text
        .as_ref()
        .is_some_and(|text| text.len() as u64 > MAX_FILE_BYTES)
    {
        return Err(SidecarError::InvalidInput);
    }

    let manager = Arc::clone(app.state::<Arc<SidecarManager>>().inner());
    let (job_id, receiver) = manager.begin_job(&question, text.as_deref(), &model_id)?;
    let done_app = app.clone();
    std::thread::spawn(move || {
        let result = receiver
            .recv()
            .unwrap_or(Err(SidecarError::SidecarFailed));
        manager.end_job();
        match result {
            Ok(answer) => {
                let _ = done_app.emit(
                    "sidecar:done",
                    json!({ "jobId": job_id, "answer": answer }),
                );
            }
            Err(error) => {
                let _ = done_app.emit(
                    "sidecar:error",
                    json!({ "jobId": job_id, "code": error.as_str() }),
                );
            }
        }
    });
    Ok(job_id)
}

/// Stops the running job, if any, by restarting the helper process.
#[tauri::command]
pub async fn stop_sidecar_job(app: AppHandle) -> Result<(), SidecarError> {
    app.state::<Arc<SidecarManager>>().stop_job();
    Ok(())
}
