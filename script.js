// OnePDF - Main JavaScript
const { PDFDocument, rgb, degrees } = PDFLib;

// State management
const state = {
    currentTool: 'merge',
    files: [],
    currentPdf: null,
    currentPdfBytes: null,
    totalPages: 0,
    selectedPages: new Set(),
    pageOrder: [],
    processedPdfBytes: null,
    thumbnailCanvases: [],
    colorPageMap: {},
    colorAnalysisDone: false,
    rotationAngle: 90
};

// Initialize PDF.js worker
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

// Theme toggle
const themeToggle = document.getElementById('theme-toggle');
const savedTheme = localStorage.getItem('onepdf-theme') || 'dark';
document.documentElement.setAttribute('data-theme', savedTheme === 'light' ? 'light' : 'dark');
themeToggle.textContent = savedTheme === 'light' ? '☀️ Light' : '🌙 Dark';
themeToggle.addEventListener('click', () => {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('onepdf-theme', next);
    themeToggle.textContent = next === 'light' ? '☀️ Light' : '🌙 Dark';
});

// DOM Elements
const dropZone = document.getElementById('drop-zone');
const fileInput = document.getElementById('file-input');
const fileListSection = document.getElementById('file-list');
const filesContainer = document.getElementById('files-container');
const previewSection = document.getElementById('preview-section');
const thumbnailsContainer = document.getElementById('thumbnails-container');
const resultSection = document.getElementById('result-section');
const resultContainer = document.getElementById('result-container');
const processBtn = document.getElementById('process-btn');
const downloadBtn = document.getElementById('download-btn');
const resetBtn = document.getElementById('reset-btn');
const prevPageBtn = document.getElementById('prev-page');
const nextPageBtn = document.getElementById('next-page');
const pageInfo = document.getElementById('page-info');
const toolBtns = document.querySelectorAll('.tool-btn');
const previewTitle = document.getElementById('preview-title');
const previewInstructions = document.getElementById('preview-instructions');
const selectAllBtn = document.getElementById('select-all-btn');
const clearSelectionBtn = document.getElementById('clear-selection-btn');
const backToFilesBtn = document.getElementById('back-to-files');
const executeActionBtn = document.getElementById('execute-action-btn');
const rotateOptions = document.getElementById('rotate-options');
const rotateAngleInput = document.getElementById('rotate-angle');
const rotateError = document.getElementById('rotate-error');

// Event Listeners
dropZone.addEventListener('click', () => fileInput.click());
dropZone.addEventListener('dragover', handleDragOver);
dropZone.addEventListener('dragleave', handleDragLeave);
dropZone.addEventListener('drop', handleDrop);
fileInput.addEventListener('change', handleFileSelect);
processBtn.addEventListener('click', handleContinue);
downloadBtn.addEventListener('click', downloadPDF);
resetBtn.addEventListener('click', resetApp);
backToFilesBtn.addEventListener('click', showFileList);
executeActionBtn.addEventListener('click', executeAction);
selectAllBtn.addEventListener('click', selectAllPages);
clearSelectionBtn.addEventListener('click', clearSelection);

function validateRotationInput() {
    const val = rotateAngleInput.value.trim();
    if (val === '' || isNaN(val) || !/^-?\d+(\.\d+)?$/.test(val)) {
        rotateAngleInput.classList.add('error');
        rotateError.classList.remove('hidden');
        return false;
    }
    rotateAngleInput.classList.remove('error');
    rotateError.classList.add('hidden');
    state.rotationAngle = parseFloat(val);
    updateSelectionUI();
    return true;
}

rotateAngleInput.addEventListener('input', validateRotationInput);

toolBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        toolBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        state.currentTool = btn.dataset.tool;
        resetApp();
        updateUIForTool();
    });
});

function updateDropZone() {
    const isMerge = state.currentTool === 'merge';
    dropZone.querySelector('h2').textContent = isMerge ? 'Drop PDFs and images here' : 'Drop PDF files here';
    fileInput.accept = isMerge ? 'application/pdf,image/png,image/jpeg,image/gif,image/webp' : 'application/pdf';
    dropZone.querySelector('p').textContent = isMerge ? 'PDF, PNG, JPG, GIF, WebP' : 'or click to browse';
}

function updateUIForTool() {
    updateDropZone();
    updateProcessButtonText();
}

// Drag and drop handlers
function handleDragOver(e) {
    e.preventDefault();
    dropZone.classList.add('drag-over');
}

function handleDragLeave(e) {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
}

function handleDrop(e) {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer.files).filter(f =>
        state.currentTool === 'merge' ? (f.type === 'application/pdf' || f.type.startsWith('image/')) : f.type === 'application/pdf'
    );
    addFiles(files);
}

function handleFileSelect(e) {
    const files = Array.from(e.target.files).filter(f =>
        state.currentTool === 'merge' ? (f.type === 'application/pdf' || f.type.startsWith('image/')) : f.type === 'application/pdf'
    );
    addFiles(files);
    fileInput.value = '';
}

// File management
function addFiles(newFiles) {
    if (state.currentTool === 'split' || state.currentTool === 'rotate' || state.currentTool === 'organize' || state.currentTool === 'compress' || state.currentTool === 'color') {
        if (state.files.length + newFiles.length > 1) {
            alert(`The ${state.currentTool} tool works with one PDF at a time`);
            return;
        }
    }
    
    for (const file of newFiles) {
        const entry = {
            id: Date.now() + Math.random(),
            file,
            name: file.name,
            size: formatFileSize(file.size),
            buffer: null
        };
        state.files.push(entry);
    }
    
    if (state.currentTool === 'merge') {
        renderFileList();
    } else {
        handleContinue();
    }
}

async function getFileBuffer(fileObj) {
    if (!fileObj.buffer) {
        fileObj.buffer = await fileObj.file.arrayBuffer();
    }
    return fileObj.buffer.slice(0);
}

let dragSrcId = null;

function removeFile(id) {
    state.files = state.files.filter(f => f.id !== id);
    renderFileList();
}

function moveFileUp(id) {
    const idx = state.files.findIndex(f => f.id === id);
    if (idx <= 0) return;
    [state.files[idx - 1], state.files[idx]] = [state.files[idx], state.files[idx - 1]];
    renderFileList();
}

function moveFileDown(id) {
    const idx = state.files.findIndex(f => f.id === id);
    if (idx < 0 || idx >= state.files.length - 1) return;
    [state.files[idx], state.files[idx + 1]] = [state.files[idx + 1], state.files[idx]];
    renderFileList();
}

function handleDragStartFile(e) {
    dragSrcId = Number(e.target.closest('.file-item').dataset.id);
    e.dataTransfer.effectAllowed = 'move';
}

function handleDragOverFile(e) {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragSrcId === null) return;
    const target = e.target.closest('.file-item');
    if (!target || Number(target.dataset.id) === dragSrcId) return;
    const rect = target.getBoundingClientRect();
    showDropMarker(target, e.clientY > rect.top + rect.height / 2);
}

function handleDragLeaveFile(e) {
    const target = e.target.closest('.file-item');
    if (target) target.classList.remove('drop-before', 'drop-after');
}

function handleDropFile(e) {
    e.preventDefault();
    clearDropMarkers();
    const targetId = Number(e.target.closest('.file-item')?.dataset.id);
    if (!targetId || dragSrcId === null || dragSrcId === targetId) return;
    const srcIdx = state.files.findIndex(f => f.id === dragSrcId);
    const tgtIdx = state.files.findIndex(f => f.id === targetId);
    if (srcIdx < 0 || tgtIdx < 0) return;
    const rect = e.target.closest('.file-item').getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    const insertPos = after ? tgtIdx + 1 : tgtIdx;
    const [item] = state.files.splice(srcIdx, 1);
    const adjustedPos = srcIdx < insertPos ? insertPos - 1 : insertPos;
    state.files.splice(adjustedPos, 0, item);
    dragSrcId = null;
    renderFileList();
}

function handleDragEndFile() {
    clearDropMarkers();
    dragSrcId = null;
}

function renderFileList() {
    if (state.files.length === 0) {
        fileListSection.classList.add('hidden');
        return;
    }
    
    fileListSection.classList.remove('hidden');
    previewSection.classList.add('hidden');
    resultSection.classList.add('hidden');
    
    filesContainer.innerHTML = state.files.map((f, i) => `
        <div class="file-item${state.currentTool === 'merge' ? ' draggable' : ''}" data-id="${f.id}" draggable="${state.currentTool === 'merge'}">
            ${state.currentTool === 'merge' ? `
            <div class="move-btns">
                <button class="move-btn" onclick="event.stopPropagation(); moveFileUp(${f.id})" ${i === 0 ? 'disabled' : ''}>&#9650;</button>
                <button class="move-btn" onclick="event.stopPropagation(); moveFileDown(${f.id})" ${i === state.files.length - 1 ? 'disabled' : ''}>&#9660;</button>
            </div>
            <span class="drag-handle">⠿</span>
            ` : ''}
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                <polyline points="14 2 14 8 20 8"></polyline>
            </svg>
            <span class="file-name">${f.name}</span>
            <span class="file-size">(${f.size})</span>
            <button class="remove-btn" onclick="removeFile(${f.id})">&times;</button>
        </div>
    `).join('');

    if (state.currentTool === 'merge') {
        document.querySelectorAll('.file-item').forEach(el => {
            el.addEventListener('dragstart', handleDragStartFile);
            el.addEventListener('dragover', handleDragOverFile);
            el.addEventListener('dragleave', handleDragLeaveFile);
            el.addEventListener('drop', handleDropFile);
            el.addEventListener('dragend', handleDragEndFile);
        });
    }
    
    updateProcessButtonText();
}

function formatFileSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function updateProcessButtonText() {
    const toolNames = {
        merge: 'Continue',
        split: 'Continue',
        compress: 'Compress',
        rotate: 'Continue',
        organize: 'Continue',
        color: 'Continue'
    };
    
    let text = toolNames[state.currentTool];
    
    if (state.currentTool === 'merge' && state.files.length > 0) {
        text = `Continue (${state.files.length} file${state.files.length > 1 ? 's' : ''})`;
    } else if ((state.currentTool === 'compress') && state.files.length > 0) {
        text = `Compress ${state.files.length} file${state.files.length > 1 ? 's' : ''}`;
    }
    
    processBtn.textContent = text;
}

function handleContinue() {
    if (state.files.length === 0) {
        alert('Please select at least one file');
        return;
    }
    
    if (state.currentTool === 'merge' && state.files.length < 2) {
        alert('Please select at least 2 files to merge');
        return;
    }
    
    if ((state.currentTool === 'split' || state.currentTool === 'rotate' || state.currentTool === 'organize' || state.currentTool === 'compress' || state.currentTool === 'color') && state.files.length > 1) {
        alert('Please select only one PDF file');
        return;
    }
    
    loadPDFForPreview();
}

async function loadPDFForPreview() {
    processBtn.innerHTML = '<span class="loading"></span> Loading...';
    processBtn.disabled = true;
    
    try {
        if (state.currentTool === 'compress') {
            state.currentPdfBytes = await getFileBuffer(state.files[0]);
            fileListSection.classList.add('hidden');
            await compressPDF();
            return;
        }
        
        if (state.currentTool === 'merge') {
            await loadMergedPreview();
        } else {
            await loadSinglePDFPreview();
        }
        
        fileListSection.classList.add('hidden');
        previewSection.classList.remove('hidden');
        previewSection.scrollIntoView({ behavior: 'smooth' });
    } catch (error) {
        console.error('Error loading PDF:', error);
        alert('Error loading PDF: ' + error.message);
    } finally {
        processBtn.innerHTML = 'Continue';
        processBtn.disabled = false;
    }
}

async function loadMergedPreview() {
    previewTitle.textContent = 'Merge PDFs';
    previewInstructions.textContent = `All ${state.files.length} file(s) will be merged in order.`;
    selectAllBtn.classList.add('hidden');
    clearSelectionBtn.classList.add('hidden');
    executeActionBtn.classList.remove('hidden');
    executeActionBtn.textContent = 'Merge PDFs';
    
    thumbnailsContainer.innerHTML = '';
    state.thumbnailCanvases = [];
    
    for (let i = 0; i < state.files.length; i++) {
        const fileObj = state.files[i];
        
        const fileTitle = document.createElement('h3');
        fileTitle.textContent = fileObj.name;
        fileTitle.style.color = 'var(--accent)';
        fileTitle.style.marginBottom = '10px';
        thumbnailsContainer.appendChild(fileTitle);
        
        if (fileObj.file.type === 'application/pdf') {
            const arrayBuffer = await getFileBuffer(fileObj);
            const pdf = await pdfjsLib.getDocument(arrayBuffer).promise;
            
            for (let j = 1; j <= pdf.numPages; j++) {
                const page = await pdf.getPage(j);
                const scale = 0.5;
                const viewport = page.getViewport({ scale });
                
                const thumbnail = document.createElement('div');
                thumbnail.className = 'thumbnail';
                
                const canvas = document.createElement('canvas');
                canvas.height = viewport.height;
                canvas.width = viewport.width;
                
                await page.render({
                    canvasContext: canvas.getContext('2d'),
                    viewport: viewport
                }).promise;
                
                const pageNum = document.createElement('div');
                pageNum.className = 'page-number';
                pageNum.innerHTML = `<span>File ${i + 1}, Page ${j}</span>`;
                
                thumbnail.appendChild(canvas);
                thumbnail.appendChild(pageNum);
                thumbnailsContainer.appendChild(thumbnail);
                
                state.thumbnailCanvases.push({ canvas, fileId: fileObj.id, pageNum: j, fileIndex: i });
            }
        } else {
            const dataUrl = await readFileAsDataURL(fileObj.file);
            const wrapper = document.createElement('div');
            wrapper.className = 'thumbnail-wrapper';
            
            const thumbnail = document.createElement('div');
            thumbnail.className = 'thumbnail';
            
            const img = document.createElement('img');
            img.src = dataUrl;
            img.alt = fileObj.name;
            img.style.width = '100%';
            img.style.display = 'block';
            thumbnail.appendChild(img);
            
            const label = document.createElement('div');
            label.className = 'page-number';
            label.innerHTML = `<span>File ${i + 1}</span>`;
            thumbnail.appendChild(label);
            
            wrapper.appendChild(thumbnail);
            thumbnailsContainer.appendChild(wrapper);
        }
    }
    
    pageInfo.textContent = `${state.files.length} files`;
    prevPageBtn.disabled = true;
    nextPageBtn.disabled = true;
}

function readFileAsDataURL(file) {
    return new Promise((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.readAsDataURL(file);
    });
}

function dataURLToBytes(dataUrl) {
    const parts = dataUrl.split(',');
    const raw = atob(parts[1]);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes;
}

async function loadSinglePDFPreview() {
    const fileObj = state.files[0];
    state.currentPdfBytes = await getFileBuffer(fileObj);
    
    const pdf = await pdfjsLib.getDocument(state.currentPdfBytes.slice(0)).promise;
    state.currentPdf = pdf;
    state.totalPages = pdf.numPages;
    state.pageOrder = Array.from({ length: pdf.numPages }, (_, i) => i);
    
    const toolInstructions = {
        split: 'Click on pages to select them for extraction.',
        organize: 'Drag page thumbnails to reorder, then click Apply.',
        rotate: 'Click on pages to select them for rotation.',
        color: 'Click "Check Colors" to identify color and black & white pages.'
    };
    
    previewTitle.textContent = `${state.currentTool.charAt(0).toUpperCase() + state.currentTool.slice(1)} PDF`;
    previewInstructions.textContent = toolInstructions[state.currentTool] || 'Select pages to process';
    
    if (state.currentTool === 'rotate') {
        rotateOptions.classList.remove('hidden');
        rotateAngleInput.value = state.rotationAngle;
        rotateAngleInput.classList.remove('error');
        rotateError.classList.add('hidden');
    } else {
        rotateOptions.classList.add('hidden');
    }
    
    if (state.currentTool === 'split' || state.currentTool === 'rotate') {
        selectAllBtn.classList.remove('hidden');
        clearSelectionBtn.classList.remove('hidden');
        executeActionBtn.classList.remove('hidden');
    } else {
        selectAllBtn.classList.add('hidden');
        clearSelectionBtn.classList.add('hidden');
    }
    
    if (state.currentTool === 'rotate') {
        executeActionBtn.textContent = 'Rotate Selected';
    } else if (state.currentTool === 'split') {
        executeActionBtn.textContent = 'Extract Selected Pages';
    } else if (state.currentTool === 'organize') {
        executeActionBtn.classList.remove('hidden');
        executeActionBtn.disabled = false;
        executeActionBtn.textContent = 'Apply New Order';
    } else if (state.currentTool === 'color') {
        executeActionBtn.classList.remove('hidden');
        executeActionBtn.disabled = false;
        executeActionBtn.textContent = 'Check Colors';
    }
    
    if (state.currentTool === 'organize') {
        state.pageOrder = Array.from({ length: pdf.numPages }, (_, i) => i);
        await renderOrganizeThumbnails(pdf);
    } else {
        await renderThumbnails(pdf);
    }
    updatePageInfo();
    updateSelectionUI();
}

async function renderThumbnails(pdf) {
    thumbnailsContainer.innerHTML = '';
    state.thumbnailCanvases = [];
    
    for (let i = 1; i <= pdf.numPages; i++) {
        const page = await pdf.getPage(i);
        const scale = 0.5;
        const viewport = page.getViewport({ scale });
        
        const thumbnail = document.createElement('div');
        thumbnail.className = 'thumbnail' + (state.selectedPages.has(i) ? ' selected' : '');
        thumbnail.dataset.pageNum = i;
        thumbnail.addEventListener('click', () => handleThumbnailClick(i, thumbnail));
        
        const canvas = document.createElement('canvas');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        await page.render({
            canvasContext: canvas.getContext('2d'),
            viewport: viewport
        }).promise;
        
        const pageNum = document.createElement('div');
        pageNum.className = 'page-number';
        pageNum.innerHTML = `<span>Page ${i}</span>`;
        
        thumbnail.appendChild(canvas);
        thumbnail.appendChild(pageNum);
        thumbnailsContainer.appendChild(thumbnail);
        
        state.thumbnailCanvases.push({ canvas, pageNum: i, thumbnail });
    }
}

let dragOrgPageIdx = null;

function clearDropMarkers() {
    document.querySelectorAll('.drop-before, .drop-after').forEach(el => {
        el.classList.remove('drop-before', 'drop-after');
    });
}

function showDropMarker(target, after) {
    clearDropMarkers();
    if (!target) return;
    target.classList.add(after ? 'drop-after' : 'drop-before');
}

async function renderOrganizeThumbnails(pdf) {
    thumbnailsContainer.innerHTML = '';
    state.thumbnailCanvases = [];
    
    for (let i = 0; i < state.pageOrder.length; i++) {
        const pageIdx = state.pageOrder[i];
        const pageNum = pageIdx + 1;
        const page = await pdf.getPage(pageNum);
        const scale = 0.5;
        const viewport = page.getViewport({ scale });
        
        const wrapper = document.createElement('div');
        wrapper.className = 'thumbnail-wrapper draggable';
        wrapper.dataset.pageIdx = pageIdx;
        wrapper.draggable = true;
        
        const thumbnail = document.createElement('div');
        thumbnail.className = 'thumbnail';
        thumbnail.dataset.pageNum = pageNum;
        
        const canvas = document.createElement('canvas');
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        await page.render({
            canvasContext: canvas.getContext('2d'),
            viewport: viewport
        }).promise;
        
        const pageNumDiv = document.createElement('div');
        pageNumDiv.className = 'page-number';
        pageNumDiv.innerHTML = `<span>Page ${pageNum}</span>`;
        
        const orderBadge = document.createElement('div');
        orderBadge.className = 'order-badge';
        orderBadge.textContent = i + 1;
        thumbnail.appendChild(orderBadge);
        
        thumbnail.appendChild(canvas);
        thumbnail.appendChild(pageNumDiv);
        wrapper.appendChild(thumbnail);
        
        wrapper.addEventListener('dragstart', (e) => {
            dragOrgPageIdx = pageIdx;
            e.dataTransfer.effectAllowed = 'move';
            wrapper.classList.add('dragging');
        });
        wrapper.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (dragOrgPageIdx === null) return;
            const rect = wrapper.getBoundingClientRect();
            showDropMarker(wrapper, e.clientY > rect.top + rect.height / 2);
        });
        wrapper.addEventListener('dragleave', () => {
            if (!wrapper.querySelector('.dragging')) {
                wrapper.classList.remove('drop-before', 'drop-after');
            }
        });
        wrapper.addEventListener('drop', (e) => {
            e.preventDefault();
            clearDropMarkers();
            const tgtPageIdx = Number(wrapper.dataset.pageIdx);
            if (dragOrgPageIdx === null || dragOrgPageIdx === tgtPageIdx) return;
            const srcPos = state.pageOrder.indexOf(dragOrgPageIdx);
            const tgtPos = state.pageOrder.indexOf(tgtPageIdx);
            if (srcPos < 0 || tgtPos < 0) return;
            const after = e.clientY > wrapper.getBoundingClientRect().top + wrapper.getBoundingClientRect().height / 2;
            const insertPos = after ? tgtPos + 1 : tgtPos;
            const [item] = state.pageOrder.splice(srcPos, 1);
            const adjustedPos = srcPos < insertPos ? insertPos - 1 : insertPos;
            state.pageOrder.splice(adjustedPos, 0, item);
            const srcWrapper = thumbnailsContainer.querySelector(`[data-page-idx="${dragOrgPageIdx}"]`);
            if (srcWrapper) {
                const tgtWrapper = wrapper;
                const ref = after ? tgtWrapper.nextElementSibling : tgtWrapper;
                if (ref !== srcWrapper) {
                    thumbnailsContainer.insertBefore(srcWrapper, ref);
                }
                thumbnailsContainer.querySelectorAll('.order-badge').forEach((badge, i) => {
                    badge.textContent = i + 1;
                });
            }
            dragOrgPageIdx = null;
        });
        wrapper.addEventListener('dragend', () => {
            clearDropMarkers();
            document.querySelectorAll('.thumbnail-wrapper').forEach(w => w.classList.remove('dragging'));
            dragOrgPageIdx = null;
        });
        
        thumbnailsContainer.appendChild(wrapper);
        state.thumbnailCanvases.push({ canvas, pageNum, thumbnail });
    }
}

function handleThumbnailClick(pageNum, thumbnail) {
    if (state.currentTool === 'split' || state.currentTool === 'rotate') {
        if (state.selectedPages.has(pageNum)) {
            state.selectedPages.delete(pageNum);
            thumbnail.classList.remove('selected');
        } else {
            state.selectedPages.add(pageNum);
            thumbnail.classList.add('selected');
        }
        updateSelectionUI();
    }
}

function updateSelectionUI() {
    if (state.currentTool === 'organize' || state.currentTool === 'color') return;
    
    const count = state.selectedPages.size;
    
    if (state.currentTool === 'rotate') {
        const angleLabel = state.rotationAngle === 270 ? '90° CCW' : `${state.rotationAngle}°`;
        executeActionBtn.textContent = count > 0 ? `Rotate ${count} Page${count > 1 ? 's' : ''} ${angleLabel}` : `Rotate Selected (${angleLabel})`;
    } else if (state.currentTool === 'split') {
        executeActionBtn.textContent = count > 0 ? `Extract ${count} Page${count > 1 ? 's' : ''}` : 'Extract Selected Pages';
    }
    
    executeActionBtn.disabled = count === 0;
}

function selectAllPages() {
    for (let i = 1; i <= state.totalPages; i++) {
        state.selectedPages.add(i);
    }
    state.thumbnailCanvases.forEach(({ thumbnail }) => {
        thumbnail.classList.add('selected');
    });
    updateSelectionUI();
}

function clearSelection() {
    state.selectedPages.clear();
    state.thumbnailCanvases.forEach(({ thumbnail }) => {
        thumbnail.classList.remove('selected');
    });
    updateSelectionUI();
}

function showFileList() {
    previewSection.classList.add('hidden');
    fileListSection.classList.remove('hidden');
    state.selectedPages.clear();
    state.pageOrder = [];
    renderFileList();
}

async function executeAction() {
    if (state.selectedPages.size === 0 && state.currentTool !== 'merge' && state.currentTool !== 'organize' && state.currentTool !== 'color') {
        alert('Please select at least one page');
        return;
    }
    
    if (state.currentTool === 'rotate' && !validateRotationInput()) {
        return;
    }
    
    executeActionBtn.innerHTML = '<span class="loading"></span> Processing...';
    executeActionBtn.disabled = true;
    
    try {
        switch (state.currentTool) {
            case 'merge':
                await mergePDFs();
                break;
            case 'split':
                await splitPDF();
                break;
            case 'compress':
                await compressPDF();
                break;
            case 'rotate':
                await rotatePDF();
                break;
            case 'organize':
                await organizePages();
                break;
            case 'color':
                await checkColors();
                break;
            default:
                alert('Tool not yet implemented');
        }
    } catch (error) {
        console.error('Error processing PDF:', error);
        alert('Error processing PDF: ' + error.message);
    } finally {
        executeActionBtn.innerHTML = 'Process';
        executeActionBtn.disabled = false;
    }
}

async function mergePDFs() {
    const mergedPdf = await PDFDocument.create();
    
    for (const fileObj of state.files) {
        if (fileObj.file.type === 'application/pdf') {
            const arrayBuffer = await getFileBuffer(fileObj);
            const pdf = await PDFDocument.load(arrayBuffer);
            const copiedPages = await mergedPdf.copyPages(pdf, pdf.getPageIndices());
            copiedPages.forEach(page => mergedPdf.addPage(page));
        } else {
            const dataUrl = await readFileAsDataURL(fileObj.file);
            const ext = fileObj.name.split('.').pop().toLowerCase();
            let image;
            if (ext === 'png' || dataUrl.startsWith('data:image/png')) {
                image = await mergedPdf.embedPng(dataURLToBytes(dataUrl));
            } else {
                image = await mergedPdf.embedJpg(dataURLToBytes(dataUrl));
            }
            const page = mergedPdf.addPage([image.width, image.height]);
            page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height });
        }
    }
    
    const pdfBytes = await mergedPdf.save();
    showResult(pdfBytes, 'Files merged successfully!');
}

async function splitPDF() {
    const selectedIndices = Array.from(state.selectedPages).map(p => p - 1).sort((a, b) => a - b);
    
    const pdfDoc = await PDFDocument.load(state.currentPdfBytes);
    const newPdf = await PDFDocument.create();
    const copiedPages = await newPdf.copyPages(pdfDoc, selectedIndices);
    copiedPages.forEach(page => newPdf.addPage(page));
    
    const pdfBytes = await newPdf.save();
    showResult(pdfBytes, `Extracted ${selectedIndices.length} page(s)!`);
}

async function compressPDF() {
    const pdfDoc = await PDFDocument.load(state.currentPdfBytes);
    
    const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
    
    const originalSize = state.files[0].file.size;
    const compressedSize = pdfBytes.length;
    const savings = ((originalSize - compressedSize) / originalSize * 100).toFixed(1);
    
    showResult(pdfBytes, `Compressed! Saved ${savings}% (${formatFileSize(originalSize)} → ${formatFileSize(compressedSize)})`);
}

async function rotatePDF() {
    const pageNums = new Set(state.selectedPages);
    const angle = state.rotationAngle;
    
    if (angle % 90 === 0) {
        const pdfDoc = await PDFDocument.load(state.currentPdfBytes);
        const pages = pdfDoc.getPages();
        for (const pageNum of pageNums) {
            const page = pages[pageNum - 1];
            const currentRotation = page.getRotation().angle;
            page.setRotation({ type: 'degrees', angle: currentRotation + angle });
        }
        const pdfBytes = await pdfDoc.save();
        const label = angle % 360 === 270 ? '90° Counter-Clockwise' : `${angle}°`;
        showResult(pdfBytes, `Rotated ${pageNums.size} page(s) ${label}!`);
    } else {
        const totalPages = state.currentPdf.numPages;
        const srcPdf = await pdfjsLib.getDocument(state.currentPdfBytes.slice(0)).promise;
        const pdfDoc = await PDFDocument.load(state.currentPdfBytes);
        const newPdf = await PDFDocument.create();
        const scale = 2;
        
        for (let i = 0; i < totalPages; i++) {
            const pageNum = i + 1;
            if (pageNums.has(pageNum)) {
                const pdfjsPage = await srcPdf.getPage(pageNum);
                const origViewport = pdfjsPage.getViewport({ scale: 1 });
                const rad = (angle * Math.PI) / 180;
                const cos = Math.abs(Math.cos(rad));
                const sin = Math.abs(Math.sin(rad));
                const newW = Math.round(origViewport.width * scale * cos + origViewport.height * scale * sin);
                const newH = Math.round(origViewport.width * scale * sin + origViewport.height * scale * cos);
                
                const viewport = pdfjsPage.getViewport({ scale, rotation: 0 });
                const pageCanvas = document.createElement('canvas');
                pageCanvas.width = newW;
                pageCanvas.height = newH;
                const ctx = pageCanvas.getContext('2d');
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, newW, newH);
                ctx.translate(newW / 2, newH / 2);
                ctx.rotate(rad);
                
                const renderCanvas = document.createElement('canvas');
                renderCanvas.width = viewport.width;
                renderCanvas.height = viewport.height;
                const renderCtx = renderCanvas.getContext('2d');
                renderCtx.fillStyle = '#FFFFFF';
                renderCtx.fillRect(0, 0, viewport.width, viewport.height);
                await pdfjsPage.render({ canvasContext: renderCtx, viewport }).promise;
                ctx.drawImage(renderCanvas, -viewport.width / 2, -viewport.height / 2, viewport.width, viewport.height);
                
                const imgData = pageCanvas.toDataURL('image/png');
                const img = await newPdf.embedPng(dataURLToBytes(imgData));
                const newPage = newPdf.addPage([img.width, img.height]);
                newPage.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
            } else {
                const [copiedPage] = await newPdf.copyPages(pdfDoc, [i]);
                newPdf.addPage(copiedPage);
            }
        }
        
        const pdfBytes = await newPdf.save();
        showResult(pdfBytes, `Rotated ${pageNums.size} page(s) ${angle}°!`);
    }
}

async function organizePages() {
    const pdfDoc = await PDFDocument.load(state.currentPdfBytes);
    const newPdf = await PDFDocument.create();
    const copiedPages = await newPdf.copyPages(pdfDoc, state.pageOrder);
    copiedPages.forEach(page => newPdf.addPage(page));
    
    const pdfBytes = await newPdf.save();
    showResult(pdfBytes, `Pages reordered successfully!`);
}

async function checkColors() {
    const colorPages = [];
    const bwPages = [];
    const blankPages = [];
    const colorThreshold = 20;
    const whiteThreshold = 240;
    const blankRatio = 0.95;

    for (const { canvas, pageNum } of state.thumbnailCanvases) {
        const ctx = canvas.getContext('2d');
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const data = imageData.data;

        let colorPixels = 0;
        let whitePixels = 0;
        let totalSampled = 0;
        const step = 4;

        for (let i = 0; i < data.length; i += 4 * step) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const a = data[i + 3];

            if (a < 128) continue;

            if (r > whiteThreshold && g > whiteThreshold && b > whiteThreshold) {
                whitePixels++;
            }

            if (Math.abs(r - g) > colorThreshold || Math.abs(g - b) > colorThreshold || Math.abs(r - b) > colorThreshold) {
                colorPixels++;
            }
            totalSampled++;
        }

        const colorRatio = totalSampled > 0 ? colorPixels / totalSampled : 0;
        const whiteRatio = totalSampled > 0 ? whitePixels / totalSampled : 0;

        let type;
        if (colorRatio > 0.005) {
            type = 'color';
        } else if (whiteRatio >= blankRatio) {
            type = 'blank';
        } else {
            type = 'bw';
        }

        state.colorPageMap[pageNum] = type;

        if (type === 'color') {
            colorPages.push(pageNum);
        } else if (type === 'blank') {
            blankPages.push(pageNum);
        } else {
            bwPages.push(pageNum);
        }
    }

    state.colorAnalysisDone = true;

    state.thumbnailCanvases.forEach(({ pageNum, thumbnail }) => {
        const existingBadge = thumbnail.querySelector('.color-badge');
        if (existingBadge) existingBadge.remove();

        const badge = document.createElement('div');
        badge.className = `color-badge ${state.colorPageMap[pageNum]}`;
        const labels = { color: 'Color', bw: 'B&W', blank: 'Blank' };
        badge.textContent = labels[state.colorPageMap[pageNum]] || 'B&W';
        thumbnail.appendChild(badge);

        const borderColors = { color: 'var(--orange)', bw: 'var(--text-secondary)', blank: 'var(--warning)' };
        thumbnail.style.borderColor = borderColors[state.colorPageMap[pageNum]] || 'var(--text-secondary)';
    });

    const colorRange = formatPageRange(colorPages);
    const bwRange = formatPageRange(bwPages);
    const blankRange = formatPageRange(blankPages);

    resultContainer.innerHTML = `
        <div class="color-result">
            <div class="color-summary">
                <h3>Color Pages: ${colorPages.length}</h3>
                <p class="range-text color-range">${colorRange || 'None'}</p>
                <button class="copy-btn" data-range="${colorRange}">Copy</button>
            </div>
            <div class="bw-summary">
                <h3>B&W Pages: ${bwPages.length}</h3>
                <p class="range-text bw-range">${bwRange || 'None'}</p>
                <button class="copy-btn" data-range="${bwRange}">Copy</button>
            </div>
            <div class="blank-summary">
                <h3>Blank Pages: ${blankPages.length}</h3>
                <p class="range-text blank-range">${blankRange || 'None'}</p>
                <button class="copy-btn" data-range="${blankRange}">Copy</button>
            </div>
        </div>
    `;

    resultContainer.querySelectorAll('.copy-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const range = btn.dataset.range;
            if (!range) return;
            navigator.clipboard.writeText(range).catch(() => {});
            btn.textContent = 'Copied!';
            setTimeout(() => { btn.textContent = 'Copy'; }, 1500);
        });
    });

    resultSection.classList.remove('hidden');
    downloadBtn.classList.add('hidden');
    resultSection.scrollIntoView({ behavior: 'smooth' });
}

function formatPageRange(pages) {
    if (!pages || pages.length === 0) return '';
    const sorted = [...pages].sort((a, b) => a - b);
    const ranges = [];
    let start = sorted[0];
    let end = sorted[0];

    for (let i = 1; i < sorted.length; i++) {
        if (sorted[i] === end + 1) {
            end = sorted[i];
        } else {
            ranges.push(start === end ? `${start}` : `${start}-${end}`);
            start = sorted[i];
            end = sorted[i];
        }
    }
    ranges.push(start === end ? `${start}` : `${start}-${end}`);
    return ranges.join(',');
}

function showResult(pdfBytes, message) {
    state.processedPdfBytes = pdfBytes;
    
    resultContainer.innerHTML = `
        <div class="success-message">✓ ${message}</div>
    `;
    
    resultSection.classList.remove('hidden');
    resultSection.scrollIntoView({ behavior: 'smooth' });
}

function downloadPDF() {
    if (!state.processedPdfBytes) return;
    
    const blob = new Blob([state.processedPdfBytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `onepdf-${state.currentTool}-${Date.now()}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function resetApp() {
    state.files = [];
    state.currentPdf = null;
    state.currentPdfBytes = null;
    state.totalPages = 0;
    state.selectedPages.clear();
    state.pageOrder = [];
    state.processedPdfBytes = null;
    state.thumbnailCanvases = [];
    state.colorPageMap = {};
    state.colorAnalysisDone = false;
    state.rotationAngle = 90;
    
    fileListSection.classList.add('hidden');
    previewSection.classList.add('hidden');
    resultSection.classList.add('hidden');
    filesContainer.innerHTML = '';
    thumbnailsContainer.innerHTML = '';
    resultContainer.innerHTML = '';
    
    selectAllBtn.classList.add('hidden');
    clearSelectionBtn.classList.add('hidden');
    executeActionBtn.classList.add('hidden');
    document.getElementById('download-btn').classList.remove('hidden');
}

updateUIForTool();

function updatePageInfo() {
    pageInfo.textContent = `Page 1 of ${state.totalPages}`;
    prevPageBtn.disabled = true;
    nextPageBtn.disabled = true;
}
