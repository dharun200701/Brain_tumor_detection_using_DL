const API_BASE = "http://127.0.0.1:5000";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png"];

const state = {
    selectedFile: null,
    previewUrl: null,
    latestPrediction: null,
    latestConfidence: null,
    isChatLoading: false
};

const elements = {};

document.addEventListener("DOMContentLoaded", () => {
    cacheElements();
    initializeIcons();
    initializeNavigation();
    initializeUpload();
    initializeChat();
    initializeStatus();
    initializePageFromHash();
});

function cacheElements() {
    const ids = [
        "sidebar", "sidebarOverlay", "menuButton", "pageTitle",
        "modelStatusChip", "dashboardModelStatus", "dashboardAssistantStatus",
        "dashboardLatestStatus", "dashboardLatestDetail", "dashboardRecentEmpty",
        "dashboardRecentResult", "dashboardRecentImage", "dashboardRecentPrediction",
        "dashboardRecentConfidence", "dropZone", "imageInput", "browseButton",
        "selectedFile", "fileName", "fileMeta", "removeFileButton", "previewFrame",
        "preview", "analyzeButton", "processingIndicator", "analysisError",
        "analysisStatusBadge", "resultEmpty", "resultContent", "predictionResult",
        "confidenceRing", "confidenceValue", "confidenceFill", "gradcamStatus",
        "originalPlaceholder", "originalResultImage", "heatmapPlaceholder",
        "heatmap", "chatContextCard", "chatMessages", "chatForm", "chatInput",
        "sendButton", "clearChatButton", "toastContainer"
    ];

    ids.forEach((id) => {
        elements[id] = document.getElementById(id);
    });
}

function initializeIcons() {
    if (window.lucide) {
        window.lucide.createIcons({
            attrs: {
                "stroke-width": 1.8
            }
        });
    }
}

function initializeNavigation() {
    document.querySelectorAll("[data-page]").forEach((button) => {
        button.addEventListener("click", () => {
            navigateTo(button.dataset.page);
        });
    });

    document.querySelectorAll("[data-page-link]").forEach((button) => {
        button.addEventListener("click", () => {
            navigateTo(button.dataset.pageLink);
        });
    });

    elements.menuButton.addEventListener("click", () => {
        setSidebarOpen(true);
    });

    elements.sidebarOverlay.addEventListener("click", () => {
        setSidebarOpen(false);
    });

    window.addEventListener("hashchange", initializePageFromHash);
}

function initializePageFromHash() {
    const page = window.location.hash.replace("#", "");
    const allowed = ["dashboard", "analysis", "assistant", "about"];
    navigateTo(allowed.includes(page) ? page : "dashboard", false);
}

function navigateTo(page, updateHash = true) {
    document.querySelectorAll(".page").forEach((section) => {
        section.classList.toggle("active", section.dataset.pageName === page);
    });

    document.querySelectorAll(".nav-item").forEach((button) => {
        button.classList.toggle("active", button.dataset.page === page);
    });

    const titles = {
        dashboard: "Dashboard overview",
        analysis: "MRI analysis workspace",
        assistant: "AI assistant",
        about: "About the model"
    };

    elements.pageTitle.textContent = titles[page] || "Dashboard overview";

    if (updateHash) {
        window.location.hash = page;
    }

    setSidebarOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (page === "assistant") {
        requestAnimationFrame(() => elements.chatInput.focus());
    }
}

function setSidebarOpen(open) {
    elements.sidebar.classList.toggle("open", open);
    elements.sidebarOverlay.classList.toggle("visible", open);
    document.body.classList.toggle("nav-open", open);
}

function initializeUpload() {
    elements.browseButton.addEventListener("click", () => elements.imageInput.click());

    elements.dropZone.addEventListener("click", (event) => {
        if (event.target.closest("button")) return;
        elements.imageInput.click();
    });

    elements.dropZone.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            elements.imageInput.click();
        }
    });

    ["dragenter", "dragover"].forEach((eventName) => {
        elements.dropZone.addEventListener(eventName, (event) => {
            event.preventDefault();
            elements.dropZone.classList.add("dragging");
        });
    });

    ["dragleave", "drop"].forEach((eventName) => {
        elements.dropZone.addEventListener(eventName, (event) => {
            event.preventDefault();
            elements.dropZone.classList.remove("dragging");
        });
    });

    elements.dropZone.addEventListener("drop", (event) => {
        const file = event.dataTransfer.files[0];
        if (file) selectFile(file);
    });

    elements.imageInput.addEventListener("change", () => {
        const file = elements.imageInput.files[0];
        if (file) selectFile(file);
    });

    elements.removeFileButton.addEventListener("click", resetUpload);
    elements.analyzeButton.addEventListener("click", analyzeImage);
}

function selectFile(file) {
    clearAnalysisError();

    if (!ALLOWED_TYPES.includes(file.type)) {
        resetUpload(false);
        showAnalysisError("Please select a JPG or PNG MRI image.");
        return;
    }

    if (file.size > MAX_FILE_SIZE) {
        resetUpload(false);
        showAnalysisError("The selected image exceeds the 10 MB size limit.");
        return;
    }

    if (state.previewUrl) {
        URL.revokeObjectURL(state.previewUrl);
    }

    state.selectedFile = file;
    state.previewUrl = URL.createObjectURL(file);

    elements.preview.src = state.previewUrl;
    elements.fileName.textContent = file.name;
    elements.fileMeta.textContent = `${formatFileSize(file.size)} · Ready to analyze`;
    elements.dropZone.classList.add("hidden");
    elements.selectedFile.classList.remove("hidden");
    elements.previewFrame.classList.remove("hidden");
    elements.analyzeButton.disabled = false;
    elements.analysisStatusBadge.textContent = "Ready to analyze";
    elements.analysisStatusBadge.className = "status-badge";

    if (state.latestPrediction) {
        elements.resultContent.classList.add("hidden");
        elements.resultEmpty.classList.remove("hidden");
    }
}

function resetUpload(clearError = true) {
    if (state.previewUrl) {
        URL.revokeObjectURL(state.previewUrl);
    }

    state.selectedFile = null;
    state.previewUrl = null;
    elements.imageInput.value = "";
    elements.preview.removeAttribute("src");
    elements.dropZone.classList.remove("hidden");
    elements.selectedFile.classList.add("hidden");
    elements.previewFrame.classList.add("hidden");
    elements.analyzeButton.disabled = true;
    elements.analysisStatusBadge.textContent = "Waiting for scan";
    elements.analysisStatusBadge.className = "status-badge";
    if (clearError) {
        clearAnalysisError();
    }
}

async function analyzeImage() {
    if (!state.selectedFile) {
        showAnalysisError("Please select an MRI image first.");
        return;
    }

    clearAnalysisError();
    setAnalysisLoading(true);
    elements.analysisStatusBadge.textContent = "Processing";
    elements.analysisStatusBadge.className = "status-badge processing";

    const formData = new FormData();
    formData.append("file", state.selectedFile);

    try {
        const response = await fetch(`${API_BASE}/predict`, {
            method: "POST",
            body: formData
        });

        const data = await response.json();

        if (!response.ok || data.error) {
            throw new Error(data.error || `Prediction request failed (${response.status})`);
        }

        if (!data.prediction || !data.heatmap) {
            throw new Error("The prediction response was incomplete.");
        }

        displayPrediction(data);
        showToast("MRI analysis completed", "success");
    } catch (error) {
        console.error("Prediction Error:", error);
        showAnalysisError(error.message || "Unable to analyze the MRI scan.");
        elements.analysisStatusBadge.textContent = "Analysis failed";
        elements.analysisStatusBadge.className = "status-badge error";
        updateDashboardLatest("Failed", "Unable to complete analysis");
    } finally {
        setAnalysisLoading(false);
    }
}

function displayPrediction(data) {
    const confidence = Number(data.confidence);
    const hasConfidence = Number.isFinite(confidence);
    const confidencePercent = hasConfidence ? confidence * 100 : null;

    state.latestPrediction = data.prediction;
    state.latestConfidence = hasConfidence ? confidence : null;

    elements.predictionResult.textContent = data.prediction;
    elements.confidenceValue.textContent = hasConfidence ? `${confidencePercent.toFixed(1)}%` : "N/A";
    elements.confidenceFill.style.width = hasConfidence ? `${confidencePercent}%` : "0%";
    elements.confidenceRing.classList.toggle("unavailable", !hasConfidence);

    elements.resultEmpty.classList.add("hidden");
    elements.resultContent.classList.remove("hidden");
    elements.analysisStatusBadge.textContent = "Analysis complete";
    elements.analysisStatusBadge.className = "status-badge success";

    elements.originalPlaceholder.classList.add("hidden");
    elements.originalResultImage.src = state.previewUrl;
    elements.originalResultImage.classList.remove("hidden");

    elements.heatmapPlaceholder.classList.add("hidden");
    elements.heatmap.src = `data:image/png;base64,${data.heatmap}`;
    elements.heatmap.classList.remove("hidden");
    elements.gradcamStatus.textContent = "Visualization ready";
    elements.gradcamStatus.className = "status-badge success";

    elements.dashboardRecentEmpty.classList.add("hidden");
    elements.dashboardRecentResult.classList.remove("hidden");
    elements.dashboardRecentImage.src = state.previewUrl;
    elements.dashboardRecentPrediction.textContent = data.prediction;
    elements.dashboardRecentConfidence.textContent = hasConfidence
        ? `Model confidence: ${confidencePercent.toFixed(2)}%`
        : "Confidence unavailable";

    updateDashboardLatest(
        "Completed",
        hasConfidence
            ? `${data.prediction} · ${confidencePercent.toFixed(1)}% confidence`
            : data.prediction
    );
    updateChatContext();
}

function setAnalysisLoading(loading) {
    elements.analyzeButton.disabled = loading;
    elements.analyzeButton.classList.toggle("hidden", loading);
    elements.processingIndicator.classList.toggle("hidden", !loading);
}

function showAnalysisError(message) {
    elements.analysisError.querySelector("span").textContent = message;
    elements.analysisError.classList.remove("hidden");
}

function clearAnalysisError() {
    elements.analysisError.classList.add("hidden");
    elements.analysisError.querySelector("span").textContent = "";
}

function updateDashboardLatest(status, detail) {
    elements.dashboardLatestStatus.textContent = status;
    elements.dashboardLatestDetail.textContent = detail;
}

async function initializeStatus() {
    elements.dashboardModelStatus.textContent = "Checking...";
    elements.dashboardAssistantStatus.textContent = "Checking...";
    elements.modelStatusChip.querySelector("span:last-child").textContent = "Model: checking";

    try {
        const response = await fetch(`${API_BASE}/`);
        const data = await response.json();

        if (!response.ok || data.status !== "success") {
            throw new Error("The Flask API health check failed.");
        }

        elements.dashboardModelStatus.textContent = "Online";
        elements.dashboardAssistantStatus.textContent = data.groq_configured ? "Ready" : "Not configured";
        elements.modelStatusChip.querySelector("span:last-child").textContent = "Model: online";
        elements.modelStatusChip.classList.add("online");
    } catch (error) {
        console.error("Status check failed:", error);
        elements.dashboardModelStatus.textContent = "Unavailable";
        elements.dashboardAssistantStatus.textContent = "Unavailable";
        elements.modelStatusChip.querySelector("span:last-child").textContent = "Model: unavailable";
        elements.modelStatusChip.classList.add("offline");
    }
}

function initializeChat() {
    elements.chatForm.addEventListener("submit", (event) => {
        event.preventDefault();
        sendMessage();
    });

    elements.chatInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            sendMessage();
        }
    });

    elements.chatInput.addEventListener("input", () => {
        elements.chatInput.style.height = "auto";
        elements.chatInput.style.height = `${Math.min(elements.chatInput.scrollHeight, 120)}px`;
    });

    document.querySelectorAll("[data-prompt]").forEach((button) => {
        button.addEventListener("click", () => {
            elements.chatInput.value = button.dataset.prompt;
            elements.chatInput.dispatchEvent(new Event("input"));
            sendMessage();
        });
    });

    elements.clearChatButton.addEventListener("click", clearChat);
}

async function sendMessage() {
    const message = elements.chatInput.value.trim();

    if (!message || state.isChatLoading) return;

    addChatMessage(message, "user");
    elements.chatInput.value = "";
    elements.chatInput.style.height = "auto";
    setChatLoading(true);

    const typing = addTypingIndicator();

    const payload = { message };

    if (state.latestPrediction) {
        payload.prediction = state.latestPrediction;
        if (state.latestConfidence !== null) {
            payload.confidence = state.latestConfidence;
        }
    }

    try {
        const response = await fetch(`${API_BASE}/chat`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(payload)
        });

        const data = await response.json();

        typing.remove();

        if (!response.ok || data.error) {
            throw new Error(data.error || `Chat request failed (${response.status})`);
        }

        if (!data.response) {
            throw new Error("The assistant returned an empty response.");
        }

        addChatMessage(data.response, "bot");
    } catch (error) {
        console.error("Chat Error:", error);
        typing.remove();
        addChatMessage(
            `I couldn't complete that request. ${error.message || "Please check that the Flask backend is running."}`,
            "bot",
            true
        );
    } finally {
        setChatLoading(false);
    }
}

function addChatMessage(message, sender, isError = false) {
    const wrapper = document.createElement("div");
    wrapper.className = `chat-message ${sender === "user" ? "user-message" : "bot-message"}`;

    const avatar = document.createElement("div");
    avatar.className = "message-avatar";
    avatar.innerHTML = sender === "user"
        ? '<i data-lucide="user"></i>'
        : '<i data-lucide="bot"></i>';

    const bubble = document.createElement("div");
    bubble.className = `message-bubble${isError ? " error" : ""}`;

    const author = document.createElement("span");
    author.textContent = sender === "user" ? "You" : "NeuroScan Assistant";

    const text = document.createElement("p");
    text.textContent = message;

    bubble.append(author, text);
    wrapper.append(avatar, bubble);
    elements.chatMessages.appendChild(wrapper);
    initializeIcons();
    scrollChat();
}

function addTypingIndicator() {
    const wrapper = document.createElement("div");
    wrapper.className = "chat-message bot-message typing-message";
    wrapper.innerHTML = `
        <div class="message-avatar"><i data-lucide="bot"></i></div>
        <div class="message-bubble typing-bubble">
            <span>NeuroScan Assistant</span>
            <div class="typing-dots" aria-label="Assistant is typing">
                <i></i><i></i><i></i>
            </div>
        </div>
    `;
    elements.chatMessages.appendChild(wrapper);
    initializeIcons();
    scrollChat();
    return wrapper;
}

function setChatLoading(loading) {
    state.isChatLoading = loading;
    elements.sendButton.disabled = loading;
    elements.chatInput.disabled = loading;
}

function clearChat() {
    elements.chatMessages.innerHTML = `
        <div class="chat-message bot-message">
            <div class="message-avatar"><i data-lucide="bot"></i></div>
            <div class="message-bubble">
                <span>NeuroScan Assistant</span>
                <p>Hello! I’m your educational AI assistant. Ask me about brain tumors, MRI imaging, Grad-CAM, or what a model prediction means.</p>
            </div>
        </div>
    `;
    initializeIcons();
    elements.chatInput.focus();
}

function updateChatContext() {
    if (!state.latestPrediction) return;

    elements.chatContextCard.innerHTML = `
        <i data-lucide="file-check-2"></i>
        <div>
            <strong>Latest result: ${escapeHtml(state.latestPrediction)}</strong>
            <span>${state.latestConfidence !== null
                ? `${(state.latestConfidence * 100).toFixed(1)}% model confidence will be shared with the assistant.`
                : "The classification will be shared with the assistant."}</span>
        </div>
    `;
    initializeIcons();
}

function scrollChat() {
    elements.chatMessages.scrollTo({
        top: elements.chatMessages.scrollHeight,
        behavior: "smooth"
    });
}

function showToast(message, type = "success") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <i data-lucide="${type === "success" ? "circle-check" : "circle-alert"}"></i>
        <span>${escapeHtml(message)}</span>
    `;
    elements.toastContainer.appendChild(toast);
    initializeIcons();

    setTimeout(() => {
        toast.classList.add("leaving");
        setTimeout(() => toast.remove(), 250);
    }, 3200);
}

function formatFileSize(bytes) {
    if (bytes < 1024 * 1024) {
        return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}
