// Go back function - checks if we're in modal or standalone
function goBack() {
    // Check if we're inside the admin modal
    if (window.parent && window.parent !== window) {
        // Try to close the modal via parent window
        if (typeof window.parent.closeAppModal === 'function') {
            window.parent.closeAppModal();
            return;
        }
    }
    // Fallback to navigation
    window.location.href = '/';
}

// Set today's date as default
document.addEventListener('DOMContentLoaded', () => {
    console.log('=== Letter Generator Started ===');
    
    // Set today's date
    const today = new Date().toISOString().split('T')[0];
    const dateInput = document.getElementById('date');
    if (dateInput) dateInput.value = today;

    setupDownloadHandler();
    setupPreviewHandler();
    setupCloseHandler();
});

// ===== DOWNLOAD HANDLER =====
function setupDownloadHandler() {
    const form = document.getElementById('letterForm');
    if (!form) return console.error('Form not found');

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        console.log('📥 Download clicked');
        
        const btn = form.querySelector('button[type="submit"]');
        const originalText = btn.textContent;
        btn.disabled = true;
        btn.textContent = '⏳ Generating PDF...';
        
        try {
            const data = Object.fromEntries(new FormData(form));
            console.log('📤 Fetching /api/generate-letter');
            
            const res = await fetch('/api/generate-letter', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(data)
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `Letter_${new Date().toISOString().split('T')[0]}.pdf`;
            a.click();
            URL.revokeObjectURL(url);
            
            console.log('✅ PDF downloaded');
            alert('✅ Letter downloaded successfully!');
        } catch (err) {
            console.error('❌ Download failed:', err);
            alert('❌ Error: ' + err.message);
        } finally {
            btn.textContent = originalText;
            btn.disabled = false;
        }
    });
}

// ===== PREVIEW HANDLER =====
function setupPreviewHandler() {
    const btn = document.getElementById('previewBtn');
    if (!btn) return console.error('Preview button not found');

    btn.addEventListener('click', async (e) => {
        e.preventDefault();
        console.log('👁️ Preview clicked');
        
        btn.disabled = true;
        btn.textContent = '⏳ Loading...';
        
        try {
            const form = document.getElementById('letterForm');
            const data = Object.fromEntries(new FormData(form));
            console.log('📤 Fetching /api/preview-letter');
            
            const res = await fetch('/api/preview-letter', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify(data)
            });

            if (!res.ok) throw new Error(`HTTP ${res.status}`);

            const result = await res.json();
            // Update the side panel preview only
            const regularPreview = document.getElementById('previewContent');
            
            if (regularPreview) {
                regularPreview.innerHTML = result.content;
            }
            
            console.log('✅ Preview displayed');
        } catch (err) {
            console.error('❌ Preview failed:', err);
            alert('❌ Error: ' + err.message);
        } finally {
            btn.textContent = '👁️ Preview';
            btn.disabled = false;
        }
    });
}

// ===== CLOSE HANDLER =====
function setupCloseHandler() {
    // Print button for side panel
    const printBtn = document.getElementById('printBtn');
    if (printBtn) {
        printBtn.addEventListener('click', () => {
            console.log('🖨️ Print clicked');
            const preview = document.getElementById('previewContent');
            if (!preview || !preview.innerHTML || preview.innerHTML.includes('Preview will appear')) {
                alert('⚠️ Please click "Preview" first');
                return;
            }

            try {
                const w = window.open('', '', 'height=700,width=900');
                w.document.write(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                        <title>Letter</title>
                        <style>
                            body { font-family: Arial; line-height: 1.6; margin: 20px; }
                            @media print { body { margin: 0; } }
                        </style>
                    </head>
                    <body>${preview.innerHTML}</body>
                    </html>
                `);
                w.document.close();
                setTimeout(() => w.print(), 250);
                console.log('✅ Print dialog opened');
            } catch (err) {
                console.error('❌ Print failed:', err);
                alert('❌ Error: ' + err.message);
            }
        });
    }
}
