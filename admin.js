const uploadForm = document.querySelector("#upload-form");
const uploadButton = document.querySelector("#upload-button");
const uploadStatus = document.querySelector("#upload-status");
const clearButton = document.querySelector("#clear-records");
const clearStatus = document.querySelector("#clear-status");

uploadForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  uploadButton.disabled = true;
  uploadStatus.textContent = "Uploading…";
  try {
    const response = await fetch("/admin/upload", {
      method: "POST",
      body: new FormData(uploadForm),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Upload failed.");
    uploadForm.reset();
    uploadStatus.textContent = result.message;
  } catch (error) {
    uploadStatus.textContent = error.message;
  } finally {
    uploadButton.disabled = false;
  }
});

clearButton.addEventListener("click", async () => {
  if (!window.confirm("Permanently delete all identifiable student download records? Aggregate counters will remain.")) return;
  clearButton.disabled = true;
  clearStatus.textContent = "Deleting…";
  try {
    const response = await fetch("/admin/clear", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Admin-Action": "clear-records",
      },
      body: JSON.stringify({ confirm: true }),
      cache: "no-store",
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Deletion failed.");
    clearStatus.textContent = result.message;
  } catch (error) {
    clearStatus.textContent = error.message;
  } finally {
    clearButton.disabled = false;
  }
});
