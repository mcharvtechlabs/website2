// Invoice Generator Script

// Initialize invoiceData
let invoiceData = {
    invoiceType: 'company',
    heroStyle: 'corporate',
    personalName: '',
    personalTaxId: '',
    companyName: 'MCHARV TECHLABS PRIVATE LIMITED',
    companyAddress: '# 53, Near Sharada School, Jayanna Layout, Attibele, Anekal, Bangalore - 562107',
    companyEmail: 'info@mcharvtechlabs.com',
    companyPhone: '+44 7775000667',
    companyGST: '33AARCM3890L1Z',
    companyPAN: 'AARCM3890L',
    companyCIN: 'U82099KA2023PTC73813',
    billToName: 'M/s A3X LIMITED',
    billToEmail: '',
    billToAddress: '62 Bartholomew Street, Newbury, Berkshire, England, RG14 7BE.',
    billToCompanyNum: '16409419',
    invoiceNumber: '', // Will be set by getCurrentMonthYear() for month number
    invoiceDate: new Date().toISOString().split('T')[0],
    servicePeriod: '', // Will be set by getCurrentMonthYear()
    accountName: 'MCHARV TECHLABS PRIVATE LIMITED',
    accountNumber: '438805000646',
    bankName: 'ICICI Bank',
    bankBranch: 'Attibele',
    ifscCode: 'ICIC0004388',
    swiftCode: 'ICICNRB002',
    website: 'https://mcharvtechlabs.com/',
    showLogo: true,
    thankYouMsg: 'We appreciate your business. Thank you!',
    termsConditions: 'Please mention the invoice number in your payment reference.\nThis is a computer-generated invoice and does not require a signature.\nPayment terms: Net 30 days from invoice date.',
    notes: '',
    gstRate: 0,
    currency: 'USD',
    customText: {},
    items: [
        {
            id: 1,
            description: '', // Will be set dynamically
            qty: 1,
            rate: 2000.00
        }
    ]
};

const DRAFT_KEY = 'mcharv-invoice-draft-v1';
const AI_LOG_KEY = 'mcharv-invoice-ai-logs-v1';
const PROFILES_KEY = 'mcharv-invoice-profiles-v1';
const CUSTOMER_PROFILES_KEY = 'mcharv-customer-profiles-v1';
let saveTimer;
let aiLogs = [];
let lastDraftLogAt = 0;
let savedProfiles = [];
let customerProfiles = [];

const DEFAULT_CUSTOMER_PROFILES = [
    {
        id: 'client-a3x',
        name: 'A3X Limited',
        billToName: 'M/s A3X LIMITED',
        billToEmail: '',
        billToAddress: '62 Bartholomew Street, Newbury, Berkshire, England, RG14 7BE.',
        billToCompanyNum: '16409419'
    },
    {
        id: 'client-akm',
        name: 'AK&M Consultancy Limited',
        billToName: 'AK&M Consultancy Limited',
        billToEmail: '',
        billToAddress: '1 The Firs, Newbury, RG14 2DG, United Kingdom',
        billToCompanyNum: '16195865'
    }
];

const INVOICE_TYPE_PRESETS = {
    personal: {
        personalName: 'Harshitha Bidarahalli Padmanabha',
        personalTaxId: '',
        companyName: 'Harshitha Bidarahalli Padmanabha',
        companyAddress: 'Flat74, Emerald House, London Road, Newbury Business Park, Newbury, RG14 2FX',
        companyEmail: 'harshithabp798@gmail.com',
        companyPhone: '+44 7775000667',
        companyGST: '',
        companyPAN: '',
        companyCIN: '',
        website: '',
        showLogo: false,
        accountName: 'Harshitha Bidarahalli Padmanabha',
        accountNumber: '',
        bankName: 'Lloyds Bank',
        bankBranch: 'Newbury',
        ifscCode: '',
        swiftCode: '',
        currency: 'GBP',
        servicePeriod: 'Services for July, August, September, October, November, December 2026',
        items: [
            {
                id: 1,
                description: 'Software Test service - July 2026',
                qty: 1,
                rate: 1025.00
            },
            {
                id: 2,
                description: 'Software Test service - August 2026',
                qty: 1,
                rate: 1300.00
            },
            {
                id: 3,
                description: 'Software Test service - September 2026',
                qty: 1,
                rate: 1300.00
            },
            {
                id: 4,
                description: 'Software Test service - October 2026',
                qty: 1,
                rate: 1300.00
            },
            {
                id: 5,
                description: 'Software Test service - November 2026',
                qty: 1,
                rate: 1300.00
            },
            {
                id: 6,
                description: 'Software Test service - December 2026',
                qty: 1,
                rate: 1300.00
            }
        ],
        customText: {
            fromHeading: '📤 FROM (SELF EMPLOYED - SERVICE PROVIDER)',
            companyGSTLabel: 'Tax ID:',
            companyPANLabel: 'Tax ID:',
            companyCINLabel: '',
            tagline: '✓ Professional Services & Solutions'
        }
    },
    company: {
        personalName: '',
        personalTaxId: '',
        companyName: 'MCHARV TECHLABS PRIVATE LIMITED',
        companyAddress: '# 53, Near Sharada School, Jayanna Layout, Attibele, Anekal, Bangalore - 562107',
        companyEmail: 'info@mcharvtechlabs.com',
        companyPhone: '+44 7775000667',
        companyGST: '33AARCM3890L1Z',
        companyPAN: 'AARCM3890L',
        companyCIN: 'U82099KA2023PTC73813',
        website: 'https://mcharvtechlabs.com/',
        showLogo: true,
        accountName: 'MCHARV TECHLABS PRIVATE LIMITED',
        accountNumber: '438805000646',
        bankName: 'ICICI Bank',
        bankBranch: 'Attibele',
        ifscCode: 'ICIC0004388',
        swiftCode: 'ICICNRB002',
        currency: 'GBP',
        servicePeriod: 'Services for July, August, September, October, November 2026',
        items: [
            {
                id: 1,
                description: 'Test Automation Framework - IoT 2026',
                qty: 1,
                rate: 5400.00
            },
            {
                id: 2,
                description: 'Design support for ACM',
                qty: 1,
                rate: 2300.00
            },
            {
                id: 3,
                description: 'Consultancy support for Simetric',
                qty: 1,
                rate: 2250.00
            }
        ],
        customText: {
            fromHeading: '📤 FROM (Service Provider)',
            companyGSTLabel: 'GSTIN:',
            companyPANLabel: 'PAN:',
            companyCINLabel: 'CIN:',
            tagline: '✓ Professional Services & Solutions'
        }
    }
};

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function invoiceText(key, fallback) {
    return escapeHtml(invoiceData.customText?.[key] ?? fallback);
}

function safeUrl(value) {
    try {
        const url = new URL(String(value));
        return ['http:', 'https:'].includes(url.protocol) ? escapeHtml(url.href) : '';
    } catch {
        return '';
    }
}

function getIssuerName() {
    if (invoiceData.invoiceType === 'personal') {
        return (invoiceData.personalName || invoiceData.companyName || 'Freelancer').trim();
    }
    return (invoiceData.companyName || 'Company').trim();
}

function getHeroStyles() {
    const themes = {
        corporate: {
            accent: '#1e40af',
            edge: '#1a365d',
            headerBackground: 'linear-gradient(90deg, #f8fafc 0%, #eff6ff 100%)'
        },
        minimal: {
            accent: '#334155',
            edge: '#0f172a',
            headerBackground: 'linear-gradient(90deg, #ffffff 0%, #f8fafc 100%)'
        },
        vivid: {
            accent: '#7c3aed',
            edge: '#312e81',
            headerBackground: 'linear-gradient(90deg, #eef2ff 0%, #faf5ff 100%)'
        }
    };
    return themes[invoiceData.heroStyle] || themes.corporate;
}

function loadAiLogs() {
    try {
        const parsed = JSON.parse(localStorage.getItem(AI_LOG_KEY));
        if (Array.isArray(parsed)) {
            aiLogs = parsed.filter(log => log && log.timestamp && log.event).slice(0, 100);
        }
    } catch (error) {
        console.warn('Unable to load AI logs:', error);
        aiLogs = [];
    }
}

function persistAiLogs() {
    try {
        localStorage.setItem(AI_LOG_KEY, JSON.stringify(aiLogs));
    } catch (error) {
        console.warn('Unable to persist AI logs:', error);
    }
}

function addAiLog(event, detail = '') {
    aiLogs.unshift({
        event,
        detail,
        timestamp: new Date().toISOString()
    });
    aiLogs = aiLogs.slice(0, 100);
    persistAiLogs();
    renderAiLogs();
}

function renderAiLogs() {
    const list = document.getElementById('aiLogsList');
    if (!list) return;
    if (!aiLogs.length) {
        list.innerHTML = '<div class="ai-log-empty">No AI logs yet. Start editing to generate activity logs.</div>';
        return;
    }

    list.innerHTML = aiLogs.map(log => {
        const timeLabel = new Date(log.timestamp).toLocaleString();
        return `
            <article class="ai-log-item">
                <div class="ai-log-event">${escapeHtml(log.event)}</div>
                <div class="ai-log-detail">${escapeHtml(log.detail || 'No extra details')}</div>
                <div class="ai-log-time">${escapeHtml(timeLabel)}</div>
            </article>
        `;
    }).join('');
}

function applyInvoiceVariantUI() {
    const isPersonal = invoiceData.invoiceType === 'personal';
    document.querySelectorAll('.company-only').forEach(node => {
        node.classList.toggle('hidden', isPersonal);
    });
    document.querySelectorAll('.personal-only').forEach(node => {
        node.classList.toggle('hidden', !isPersonal);
    });

    const issuerHeadingText = document.getElementById('issuerHeadingText');
    const issuerHeadingSubtext = document.getElementById('issuerHeadingSubtext');
    const issuerNameLabel = document.getElementById('issuerNameLabel');

    if (issuerHeadingText) issuerHeadingText.textContent = isPersonal ? 'Personal Details' : 'Company Details';
    if (issuerHeadingSubtext) issuerHeadingSubtext.textContent = isPersonal ? 'Your personal billing information' : 'Your company information';
    if (issuerNameLabel) issuerNameLabel.textContent = isPersonal ? 'Display Name *' : 'Company Name *';

    const personalNameField = document.getElementById('personalName');
    if (personalNameField) {
        personalNameField.required = isPersonal;
    }
}

function applyInvoiceTypePreset(invoiceType) {
    const preset = INVOICE_TYPE_PRESETS[invoiceType];
    if (!preset) return;

    invoiceData = {
        ...invoiceData,
        ...preset,
        items: Array.isArray(preset.items)
            ? preset.items.map((item, index) => ({
                id: Number.isFinite(Number(item.id)) ? Number(item.id) : index + 1,
                description: String(item.description ?? ''),
                qty: Math.max(0.01, Number(item.qty) || 1),
                rate: Math.max(0, Number(item.rate) || 0)
            }))
            : invoiceData.items,
        invoiceType,
        customText: {
            ...(invoiceData.customText || {}),
            ...(preset.customText || {})
        }
    };
}

function loadSavedProfiles() {
    try {
        const parsed = JSON.parse(localStorage.getItem(PROFILES_KEY));
        savedProfiles = Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.warn('Unable to load saved profiles:', error);
        savedProfiles = [];
    }
}

function persistSavedProfiles() {
    try {
        localStorage.setItem(PROFILES_KEY, JSON.stringify(savedProfiles));
    } catch (error) {
        console.warn('Unable to save profiles:', error);
    }
}

function renderSavedProfiles() {
    const select = document.getElementById('savedProfileSelect');
    if (!select) return;
    const previousValue = select.value;
    select.innerHTML = '<option value="">Select a saved profile</option>';
    savedProfiles.forEach(profile => {
        const option = document.createElement('option');
        option.value = profile.id;
        option.textContent = `${profile.name} (${profile.invoiceType === 'personal' ? 'Personal' : 'Company'})`;
        select.appendChild(option);
    });
    if (previousValue && savedProfiles.some(profile => profile.id === previousValue)) {
        select.value = previousValue;
    }
}

function getProfileSnapshot() {
    return {
        ...invoiceData,
        items: invoiceData.items.map(item => ({ ...item })),
        customText: { ...(invoiceData.customText || {}) }
    };
}

function addCurrentProfile() {
    syncInvoiceFromForm();
    const suggestedName = `${invoiceData.invoiceType === 'personal' ? 'Personal' : 'Company'}-${invoiceData.billToName || invoiceData.invoiceNumber || 'Profile'}`;
    const profileName = window.prompt('Profile name', suggestedName);
    if (!profileName || !profileName.trim()) return;

    const profile = {
        id: `profile-${Date.now()}`,
        name: profileName.trim(),
        invoiceType: invoiceData.invoiceType,
        data: getProfileSnapshot()
    };
    savedProfiles.unshift(profile);
    savedProfiles = savedProfiles.slice(0, 50);
    persistSavedProfiles();
    renderSavedProfiles();
    const select = document.getElementById('savedProfileSelect');
    if (select) select.value = profile.id;
    addAiLog('Profile saved', `Saved reusable profile "${profile.name}".`);
}

function loadSelectedProfile() {
    const select = document.getElementById('savedProfileSelect');
    const selectedId = select?.value;
    if (!selectedId) {
        window.alert('Please select a profile to load.');
        return;
    }
    const profile = savedProfiles.find(entry => entry.id === selectedId);
    if (!profile) {
        window.alert('Profile not found.');
        return;
    }

    invoiceData = {
        ...invoiceData,
        ...profile.data,
        items: Array.isArray(profile.data.items) ? profile.data.items.map((item, index) => ({
            id: Number.isFinite(Number(item.id)) ? Number(item.id) : index + 1,
            description: String(item.description ?? ''),
            qty: Math.max(0.01, Number(item.qty) || 1),
            rate: Math.max(0, Number(item.rate) || 0)
        })) : invoiceData.items,
        customText: profile.data.customText && typeof profile.data.customText === 'object' ? profile.data.customText : {}
    };

    populateInvoiceForm();
    applyInvoiceVariantUI();
    initializeItems();
    generateInvoice();
    saveInvoiceDraft();
    addAiLog('Profile loaded', `Loaded profile "${profile.name}".`);
}

function deleteSelectedProfile() {
    const select = document.getElementById('savedProfileSelect');
    const selectedId = select?.value;
    if (!selectedId) {
        window.alert('Please select a profile to delete.');
        return;
    }
    const profile = savedProfiles.find(entry => entry.id === selectedId);
    if (!profile) return;
    if (!window.confirm(`Delete profile "${profile.name}"?`)) return;

    savedProfiles = savedProfiles.filter(entry => entry.id !== selectedId);
    persistSavedProfiles();
    renderSavedProfiles();
    addAiLog('Profile deleted', `Deleted profile "${profile.name}".`);
}

function normalizeCustomerProfile(profile, index = 0) {
    const rawName = String(profile.name || profile.billToName || `Client ${index + 1}`).trim();
    return {
        id: String(profile.id || `client-${Date.now()}-${index}`),
        name: rawName || `Client ${index + 1}`,
        billToName: String(profile.billToName || '').trim(),
        billToEmail: String(profile.billToEmail || '').trim(),
        billToAddress: String(profile.billToAddress || '').trim(),
        billToCompanyNum: String(profile.billToCompanyNum || '').trim()
    };
}

function loadCustomerProfiles() {
    try {
        const parsed = JSON.parse(localStorage.getItem(CUSTOMER_PROFILES_KEY));
        if (Array.isArray(parsed) && parsed.length) {
            customerProfiles = parsed.map((profile, index) => normalizeCustomerProfile(profile, index));
            return;
        }
    } catch (error) {
        console.warn('Unable to load customer profiles:', error);
    }
    customerProfiles = DEFAULT_CUSTOMER_PROFILES.map((profile, index) => normalizeCustomerProfile(profile, index));
    persistCustomerProfiles();
}

function persistCustomerProfiles() {
    try {
        localStorage.setItem(CUSTOMER_PROFILES_KEY, JSON.stringify(customerProfiles));
    } catch (error) {
        console.warn('Unable to save customer profiles:', error);
    }
}

function renderCustomerProfiles() {
    const select = document.getElementById('customerProfileSelect');
    if (!select) return;
    const previousValue = select.value;
    select.innerHTML = '<option value="">Select a saved client</option>';
    customerProfiles.forEach(profile => {
        const option = document.createElement('option');
        option.value = profile.id;
        option.textContent = profile.name;
        select.appendChild(option);
    });
    if (previousValue && customerProfiles.some(profile => profile.id === previousValue)) {
        select.value = previousValue;
    }
}

function addCurrentCustomerProfile() {
    syncInvoiceFromForm();
    const suggestedName = invoiceData.billToName || 'New Client';
    const profileName = window.prompt('Client profile name', suggestedName);
    if (!profileName || !profileName.trim()) return;

    const profile = normalizeCustomerProfile({
        id: `client-${Date.now()}`,
        name: profileName.trim(),
        billToName: invoiceData.billToName,
        billToEmail: invoiceData.billToEmail,
        billToAddress: invoiceData.billToAddress,
        billToCompanyNum: invoiceData.billToCompanyNum
    });

    customerProfiles.unshift(profile);
    customerProfiles = customerProfiles.slice(0, 100);
    persistCustomerProfiles();
    renderCustomerProfiles();
    const select = document.getElementById('customerProfileSelect');
    if (select) select.value = profile.id;
    addAiLog('Client profile saved', `Saved ${profile.name}.`);
}

function loadSelectedCustomerProfile() {
    const select = document.getElementById('customerProfileSelect');
    const selectedId = select?.value;
    if (!selectedId) {
        window.alert('Please select a client profile to load.');
        return;
    }

    const profile = customerProfiles.find(entry => entry.id === selectedId);
    if (!profile) {
        window.alert('Selected client profile was not found.');
        return;
    }

    invoiceData.billToName = profile.billToName;
    invoiceData.billToEmail = profile.billToEmail;
    invoiceData.billToAddress = profile.billToAddress;
    invoiceData.billToCompanyNum = profile.billToCompanyNum;

    populateInvoiceForm();
    generateInvoice();
    scheduleInvoiceSave();
    addAiLog('Client profile loaded', `Loaded ${profile.name}.`);
}

function deleteSelectedCustomerProfile() {
    const select = document.getElementById('customerProfileSelect');
    const selectedId = select?.value;
    if (!selectedId) {
        window.alert('Please select a client profile to delete.');
        return;
    }

    const profile = customerProfiles.find(entry => entry.id === selectedId);
    if (!profile) return;
    if (!window.confirm(`Delete client profile "${profile.name}"?`)) return;

    customerProfiles = customerProfiles.filter(entry => entry.id !== selectedId);
    persistCustomerProfiles();
    renderCustomerProfiles();
    addAiLog('Client profile deleted', `Deleted ${profile.name}.`);
}

// Get current month name and update invoice number with month
function getCurrentMonthYear() {
    const today = new Date();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
                       'July', 'August', 'September', 'October', 'November', 'December'];
    const monthName = monthNames[today.getMonth()];
    const monthNumber = String(today.getMonth() + 1).padStart(2, '0'); // Get month number (01-12)
    const year = today.getFullYear();
    // Update invoice number with current month
    invoiceData.invoiceNumber = `INV-${year}-27-A3X-${monthNumber}`;
    // Update service description dynamically
    invoiceData.items[0].description = `Web Customization and Product Service in ${monthName} ${year}`;
    return `Services for ${monthName} ${year}`;
}

// Set today's date as default and current month
document.addEventListener('DOMContentLoaded', function() {
    loadAiLogs();
    loadSavedProfiles();
    loadCustomerProfiles();
    if (!restoreInvoiceDraft()) {
        invoiceData.invoiceDate = new Date().toISOString().split('T')[0];
        invoiceData.servicePeriod = getCurrentMonthYear();
    }
    populateInvoiceForm();
    applyInvoiceVariantUI();
    renderAiLogs();
    renderSavedProfiles();
    renderCustomerProfiles();
    wireActionButtons();
    initializeItems();
    generateInvoice();
    fitInvoicePreview();

    document.querySelectorAll('.invoice-editor input, .invoice-editor textarea, .invoice-editor select').forEach(field => {
        field.addEventListener('input', handleInvoiceInput);
        field.addEventListener('change', handleInvoiceInput);
    });

    if ('ResizeObserver' in window) {
        const previewObserver = new ResizeObserver(fitInvoicePreview);
        previewObserver.observe(document.getElementById('tab-preview'));
    } else {
        window.addEventListener('resize', fitInvoicePreview);
    }
});

function wireActionButtons() {
    const form = document.getElementById('invoiceForm');
    if (form) {
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            updateInvoice(true);
        });
    }

    document.getElementById('addItemBtn')?.addEventListener('click', addItem);
    document.getElementById('removeLogoBtn')?.addEventListener('click', () => {
        const showLogoCheckbox = document.getElementById('showLogo');
        if (showLogoCheckbox) {
            showLogoCheckbox.checked = false;
        }
        handleInvoiceInput();
        addAiLog('Logo removed', 'Logo hidden for preview, PDF, and email.');
    });
    document.getElementById('invoiceType')?.addEventListener('change', () => {
        const selectedType = document.getElementById('invoiceType')?.value || 'company';
        applyInvoiceTypePreset(selectedType);
        populateInvoiceForm();
        applyInvoiceVariantUI();
        initializeItems();
        generateInvoice();
        scheduleInvoiceSave();
        addAiLog('Invoice variant changed', `Switched to ${invoiceData.invoiceType} mode.`);
    });
    document.getElementById('clearAiLogsBtn')?.addEventListener('click', () => {
        aiLogs = [];
        persistAiLogs();
        renderAiLogs();
    });
    document.getElementById('addSavedProfileBtn')?.addEventListener('click', addCurrentProfile);
    document.getElementById('loadSavedProfileBtn')?.addEventListener('click', loadSelectedProfile);
    document.getElementById('deleteSavedProfileBtn')?.addEventListener('click', deleteSelectedProfile);
    document.getElementById('addCustomerProfileBtn')?.addEventListener('click', addCurrentCustomerProfile);
    document.getElementById('loadCustomerProfileBtn')?.addEventListener('click', loadSelectedCustomerProfile);
    document.getElementById('deleteCustomerProfileBtn')?.addEventListener('click', deleteSelectedCustomerProfile);

    document.getElementById('newInvoiceBtn')?.addEventListener('click', resetInvoice);
    document.getElementById('saveDraftBtn')?.addEventListener('click', saveInvoiceDraft);
    document.getElementById('updatePreviewBtn')?.addEventListener('click', () => updateInvoice(true));
    document.getElementById('printBtn')?.addEventListener('click', printInvoice);
    document.getElementById('downloadPdfBtn')?.addEventListener('click', downloadPDF);
    document.getElementById('sendEmailBtn')?.addEventListener('click', openEmailModal);

    document.getElementById('modalCloseBtn')?.addEventListener('click', closeEmailModal);
    document.getElementById('modalCancelBtn')?.addEventListener('click', closeEmailModal);
    document.getElementById('sendInvoiceButton')?.addEventListener('click', sendInvoiceEmail);
}

function fitInvoicePreview() {
    const preview = document.getElementById('invoicePreview');
    const documentNode = preview?.querySelector('.invoice-document');
    if (!preview || !documentNode || window.matchMedia('print').matches) return;

    const style = window.getComputedStyle(preview);
    const horizontalPadding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const availableWidth = Math.max(240, preview.clientWidth - horizontalPadding);
    const naturalWidth = 900;
    const scale = Math.min(1, availableWidth / naturalWidth);

    documentNode.style.transform = `scale(${scale})`;
    preview.style.setProperty('--invoice-preview-scale', scale);
    preview.style.height = `${Math.ceil(documentNode.scrollHeight * scale + 48)}px`;
}

function switchTab(tabName) {
    const selectedTab = document.getElementById(`tab-${tabName}`);
    if (selectedTab) {
        selectedTab.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function handleInvoiceInput() {
    syncInvoiceFromForm();
    applyInvoiceVariantUI();
    generateInvoice();
    scheduleInvoiceSave();
}

// Toggle Form (kept for backward compatibility)
function toggleForm() {
    switchTab('company');
}

// Toggle Items Form (kept for backward compatibility)
function toggleItems() {
    switchTab('items');
}

// Initialize Items Table
function initializeItems() {
    const tbody = document.getElementById('itemsBody');
    tbody.innerHTML = '';
    
    invoiceData.items.forEach((item, index) => {
        addItemRow(item, index + 1);
    });
}

// Add Item Row
function addItemRow(item, sno) {
    const tbody = document.getElementById('itemsBody');
    const tr = document.createElement('tr');
    tr.dataset.itemId = item.id;

    const serialCell = document.createElement('td');
    serialCell.textContent = String(sno);

    const descriptionCell = document.createElement('td');
    const descriptionInput = document.createElement('input');
    descriptionInput.type = 'text';
    descriptionInput.value = item.description;
    descriptionInput.setAttribute('aria-label', `Item ${sno} description`);
    descriptionInput.addEventListener('input', (event) => {
        updateItem(item.id, 'description', event.target.value);
    });
    descriptionCell.appendChild(descriptionInput);

    const qtyCell = document.createElement('td');
    const qtyInput = document.createElement('input');
    qtyInput.type = 'number';
    qtyInput.value = String(item.qty);
    qtyInput.min = '0.01';
    qtyInput.step = '0.01';
    qtyInput.setAttribute('aria-label', `Item ${sno} quantity`);
    qtyInput.addEventListener('input', (event) => {
        updateItem(item.id, 'qty', parseFloat(event.target.value));
    });
    qtyCell.appendChild(qtyInput);

    const rateCell = document.createElement('td');
    const rateInput = document.createElement('input');
    rateInput.type = 'number';
    rateInput.value = Number(item.rate).toFixed(2);
    rateInput.min = '0';
    rateInput.step = '0.01';
    rateInput.setAttribute('aria-label', `Item ${sno} rate`);
    rateInput.addEventListener('input', (event) => {
        updateItem(item.id, 'rate', parseFloat(event.target.value));
    });
    rateCell.appendChild(rateInput);

    const amountCell = document.createElement('td');
    amountCell.textContent = (item.qty * item.rate).toFixed(2);

    const actionCell = document.createElement('td');
    const deleteButton = document.createElement('button');
    deleteButton.className = 'delete-btn';
    deleteButton.type = 'button';
    deleteButton.textContent = 'Delete';
    deleteButton.addEventListener('click', () => deleteItem(item.id));
    actionCell.appendChild(deleteButton);

    tr.append(serialCell, descriptionCell, qtyCell, rateCell, amountCell, actionCell);
    tbody.appendChild(tr);
}

// Add New Item
function addItem() {
    const newId = Math.max(...invoiceData.items.map(i => i.id), 0) + 1;
    invoiceData.items.push({
        id: newId,
        description: 'New Service Description',
        qty: 1,
        rate: 0
    });
    initializeItems();
    generateInvoice();
    scheduleInvoiceSave();
    addAiLog('Line item added', `Total items: ${invoiceData.items.length}`);
}

// Update Item
function updateItem(id, field, value) {
    const item = invoiceData.items.find(i => i.id === id);
    if (item) {
        item[field] = field === 'description' ? String(value) : Math.max(field === 'qty' ? 0.01 : 0, Number(value) || (field === 'qty' ? 0.01 : 0));
        const amountCell = document.querySelector(`[data-item-id="${item.id}"] td:nth-child(5)`);
        if (amountCell) {
            amountCell.textContent = (item.qty * item.rate).toFixed(2);
        }
        generateInvoice();
        scheduleInvoiceSave();
    }
}

// Delete Item
function deleteItem(id) {
    invoiceData.items = invoiceData.items.filter(i => i.id !== id);
    if (invoiceData.items.length === 0) {
        invoiceData.items.push({
            id: 1,
            description: 'Service Description',
            qty: 1,
            rate: 0
        });
    }
    initializeItems();
    generateInvoice();
    scheduleInvoiceSave();
    addAiLog('Line item deleted', `Removed item #${id}. Remaining: ${invoiceData.items.length}`);
}

// Update Invoice from Form
function syncInvoiceFromForm() {
    invoiceData.invoiceType = document.getElementById('invoiceType')?.value || invoiceData.invoiceType || 'company';
    invoiceData.heroStyle = document.getElementById('heroStyle')?.value || invoiceData.heroStyle || 'corporate';
    invoiceData.personalName = document.getElementById('personalName')?.value || '';
    invoiceData.personalTaxId = document.getElementById('personalTaxId')?.value || '';
    invoiceData.companyName = document.getElementById('companyName').value;
    invoiceData.companyAddress = document.getElementById('companyAddress').value;
    invoiceData.companyEmail = document.getElementById('companyEmail').value;
    invoiceData.companyPhone = document.getElementById('companyPhone').value;
    invoiceData.companyGST = document.getElementById('companyGST').value;
    invoiceData.companyPAN = document.getElementById('companyPAN').value;
    invoiceData.companyCIN = document.getElementById('companyCIN').value;
    invoiceData.billToName = document.getElementById('billToName').value;
    invoiceData.billToEmail = document.getElementById('billToEmail').value;
    invoiceData.billToAddress = document.getElementById('billToAddress').value;
    invoiceData.billToCompanyNum = document.getElementById('billToCompanyNum').value;
    invoiceData.invoiceNumber = document.getElementById('invoiceNumber').value;
    invoiceData.invoiceDate = document.getElementById('invoiceDate').value;
    invoiceData.servicePeriod = document.getElementById('servicePeriod').value;
    invoiceData.currency = document.getElementById('currency').value;
    invoiceData.accountName = document.getElementById('accountName').value;
    invoiceData.accountNumber = document.getElementById('accountNumber').value;
    invoiceData.bankName = document.getElementById('bankName').value;
    invoiceData.bankBranch = document.getElementById('bankBranch').value;
    invoiceData.ifscCode = document.getElementById('ifscCode').value;
    invoiceData.swiftCode = document.getElementById('swiftCode').value;
    invoiceData.website = document.getElementById('website').value;
    invoiceData.showLogo = document.getElementById('showLogo')?.checked ?? true;
    invoiceData.thankYouMsg = document.getElementById('thankYouMsg').value;
    invoiceData.termsConditions = document.getElementById('termsConditions').value;
    invoiceData.notes = document.getElementById('notes').value;
}

function updateInvoice(showPreview = false) {
    syncInvoiceFromForm();
    applyInvoiceVariantUI();
    generateInvoice();
    saveInvoiceDraft();
    addAiLog('Invoice preview updated', `Variant: ${invoiceData.invoiceType}, Hero: ${invoiceData.heroStyle}`);
    if (showPreview) {
        document.getElementById('tab-preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function populateInvoiceForm() {
    Object.entries(invoiceData).forEach(([key, value]) => {
        const field = document.getElementById(key);
        if (field && key !== 'items' && key !== 'gstRate') {
            if (field.type === 'checkbox') {
                field.checked = Boolean(value);
            } else {
                field.value = value ?? '';
            }
        }
    });
}

function scheduleInvoiceSave() {
    clearTimeout(saveTimer);
    const saveStatus = document.getElementById('saveStatus');
    if (saveStatus) saveStatus.innerHTML = '<i class="fas fa-pen"></i> Saving...';
    saveTimer = setTimeout(saveInvoiceDraft, 400);
}

function saveInvoiceDraft() {
    syncInvoiceFromForm();
    const saveStatus = document.getElementById('saveStatus');
    try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(invoiceData));
        if (saveStatus) saveStatus.innerHTML = '<i class="fas fa-check"></i> Saved locally';
        const now = Date.now();
        if (now - lastDraftLogAt > 15000) {
            addAiLog('Draft saved', `Invoice ${invoiceData.invoiceNumber || 'without number'} stored locally.`);
            lastDraftLogAt = now;
        }
        return true;
    } catch (error) {
        console.error('Unable to save invoice draft:', error);
        if (saveStatus) saveStatus.innerHTML = '<i class="fas fa-triangle-exclamation"></i> Not saved';
        return false;
    }
}

function restoreInvoiceDraft() {
    try {
        const saved = JSON.parse(localStorage.getItem(DRAFT_KEY));
        if (!saved || !Array.isArray(saved.items) || saved.items.length === 0) return false;
        invoiceData = {
            ...invoiceData,
            ...saved,
            customText: saved.customText && typeof saved.customText === 'object' ? saved.customText : {},
            items: saved.items.map((item, index) => ({
                id: Number.isFinite(Number(item.id)) ? Number(item.id) : index + 1,
                description: String(item.description ?? ''),
                qty: Math.max(0.01, Number(item.qty) || 1),
                rate: Math.max(0, Number(item.rate) || 0)
            }))
        };
        return true;
    } catch (error) {
        console.warn('Unable to restore invoice draft:', error);
        localStorage.removeItem(DRAFT_KEY);
        return false;
    }
}

function resetInvoice() {
    if (!window.confirm('Start a new invoice? The saved draft in this browser will be replaced.')) return;
    localStorage.removeItem(DRAFT_KEY);
    addAiLog('Invoice reset', 'Started a fresh invoice workspace.');
    window.location.reload();
}

function validateInvoice() {
    const form = document.getElementById('invoiceForm');
    if (!form.checkValidity()) {
        form.reportValidity();
        return false;
    }
    if (!invoiceData.items.length || invoiceData.items.some(item => !item.description.trim() || item.qty <= 0 || item.rate < 0)) {
        window.alert('Add a description, positive quantity, and valid rate for every line item.');
        switchTab('items');
        return false;
    }
    return true;
}

// Calculate Totals
function calculateTotals() {
    const subtotal = invoiceData.items.reduce((sum, item) => sum + (item.qty * item.rate), 0);
    const gst = (subtotal * invoiceData.gstRate) / 100;
    const grandTotal = subtotal + gst;
    
    return {
        subtotal: subtotal.toFixed(2),
        gst: gst.toFixed(2),
        grandTotal: grandTotal.toFixed(2)
    };
}

// Convert Number to Words
function numberToWords(num) {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];
    
    if (num === 0) return 'Zero';
    
    function convert(n) {
        if (n === 0) return '';
        if (n < 10) return ones[n];
        if (n < 20) return teens[n - 10];
        if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + ones[n % 10] : '');
        if (n < 1000) return ones[Math.floor(n / 100)] + ' Hundred' + (n % 100 ? ' ' + convert(n % 100) : '');
        return '';
    }
    
    let num_int = Math.floor(num);
    let num_decimal = Math.round((num - num_int) * 100);
    
    let words = '';
    let scaleIndex = 0;
    
    while (num_int > 0) {
        if (num_int % 1000 !== 0) {
            words = convert(num_int % 1000) + (scales[scaleIndex] ? ' ' + scales[scaleIndex] : '') + (words ? ' ' + words : '');
        }
        num_int = Math.floor(num_int / 1000);
        scaleIndex++;
    }
    
    if (num_decimal > 0) {
        words += ' and ' + convert(num_decimal) + ' Cents';
    }
    
    return words;
}

// Format Date
function formatDate(dateString) {
    const options = { year: 'numeric', month: 'short', day: 'numeric' };
    return new Date(`${dateString}T00:00:00`).toLocaleDateString('en-US', options);
}

// Get Currency Symbol
function getCurrencySymbol() {
    return {
        USD: '$',
        INR: '₹',
        EUR: '€',
        GBP: '£'
    }[invoiceData.currency] || invoiceData.currency;
}

// Get Currency Label
function getCurrencyLabel() {
    return invoiceData.currency || 'USD';
}

function getAmountInWords(total) {
    const currencyNames = {
        USD: 'US Dollars',
        INR: 'Indian Rupees',
        EUR: 'Euros',
        GBP: 'Pounds Sterling'
    };
    const minorUnits = {
        USD: 'Cents',
        INR: 'Paise',
        EUR: 'Cents',
        GBP: 'Pence'
    };
    const words = numberToWords(total).replace(' Cents', ` ${minorUnits[invoiceData.currency] || 'Cents'}`);
    return `${currencyNames[invoiceData.currency] || invoiceData.currency} ${words} Only`;
}

// Generate Invoice
function generateInvoice() {
    const totals = calculateTotals();
    const amountWords = getAmountInWords(parseFloat(totals.grandTotal));
    const currencySymbol = getCurrencySymbol();
    const currencyLabel = getCurrencyLabel();
    const isPersonal = invoiceData.invoiceType === 'personal';
    const issuerName = getIssuerName();
    const heroStyles = getHeroStyles();
    const issuerNameField = isPersonal ? 'personalName' : 'companyName';
    const issuerCardHeading = isPersonal ? '📤 FROM (Freelancer)' : '📤 FROM (Service Provider)';
    const issuerRegLines = [];
    if (isPersonal) {
        issuerRegLines.push(`<div style="font-size: 11px; color: #0c4a6e; margin-bottom: 3px;"><strong data-editable="custom:companyPANLabel">${invoiceText('companyPANLabel', 'Tax ID:')}</strong> <span style="color: #164e63; font-family: 'Courier New', monospace;" data-editable="personalTaxId">${escapeHtml(invoiceData.personalTaxId || invoiceData.companyPAN || '-')}</span></div>`);
    } else {
        if (String(invoiceData.companyGST || '').trim()) {
            issuerRegLines.push(`<div style="font-size: 11px; color: #0c4a6e; margin-bottom: 3px;"><strong data-editable="custom:companyGSTLabel">${invoiceText('companyGSTLabel', 'GSTIN:')}</strong> <span style="color: #164e63; font-family: 'Courier New', monospace;" data-editable="companyGST">${escapeHtml(invoiceData.companyGST)}</span></div>`);
        }
        if (String(invoiceData.companyPAN || '').trim()) {
            issuerRegLines.push(`<div style="font-size: 11px; color: #0c4a6e; margin-bottom: 3px;"><strong data-editable="custom:companyPANLabel">${invoiceText('companyPANLabel', 'PAN:')}</strong> <span style="color: #164e63; font-family: 'Courier New', monospace;" data-editable="companyPAN">${escapeHtml(invoiceData.companyPAN)}</span></div>`);
        }
        if (String(invoiceData.companyCIN || '').trim()) {
            issuerRegLines.push(`<div style="font-size: 11px; color: #0c4a6e;"><strong data-editable="custom:companyCINLabel">${invoiceText('companyCINLabel', 'CIN:')}</strong> <span style="color: #164e63; font-family: 'Courier New', monospace;" data-editable="companyCIN">${escapeHtml(invoiceData.companyCIN)}</span></div>`);
        }
    }
    const issuerRegLine = issuerRegLines.join('');
    const termsHtml = invoiceData.termsConditions
        .split(/\r?\n/)
        .filter(Boolean)
        .map(term => `✓ ${escapeHtml(term)}`)
        .join('<br/>');
    const notesHtml = invoiceData.notes
        ? `<div style="margin-bottom: 20px; padding: 12px 16px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px;"><strong>Notes:</strong> <span data-editable="notes">${escapeHtml(invoiceData.notes).replace(/\n/g, '<br/>')}</span></div>`
        : '';
    const logoHtml = invoiceData.showLogo
        ? '<img src="./logo.avif" alt="MCHARV TECHLABS" style="width: 70px; height: 70px; border-radius: 12px; box-shadow: 0 4px 16px rgba(30, 64, 175, 0.4); border: 2px solid #3b82f6; object-fit: cover;">'
        : '';
    
    const itemsHtml = invoiceData.items.map((item, index) => `
        <tr style="border-bottom: 2px solid #3b82f6; ${index % 2 === 0 ? 'background: #f0f9ff;' : 'background: white;'}">
            <td style="padding: 14px 12px; text-align: left; font-weight: 700; color: #1e40af; border: 2px solid #3b82f6; background: linear-gradient(90deg, #dbeafe 0%, rgba(219, 234, 254, 0) 100%);">${index + 1}</td>
            <td style="padding: 14px 12px; text-align: left; color: #1f2937; font-weight: 500; border: 2px solid #3b82f6; line-height: 1.5;" data-editable="itemDesc-${index}">${escapeHtml(item.description)}</td>
            <td style="padding: 14px 12px; text-align: center; color: #1a365d; font-weight: 700; border: 2px solid #3b82f6;" data-editable="itemQty-${index}">${item.qty}</td>
            <td style="padding: 14px 12px; text-align: right; color: #1a365d; font-weight: 700; border: 2px solid #3b82f6;" data-editable="itemRate-${index}">${currencySymbol}${parseFloat(item.rate).toFixed(2)}</td>
            <td style="padding: 14px 12px; text-align: right; color: #1e40af; font-weight: 800; border: 2px solid #3b82f6; background: linear-gradient(90deg, rgba(219, 234, 254, 0) 0%, #dbeafe 100%);">${currencySymbol}${(item.qty * item.rate).toFixed(2)}</td>
        </tr>
    `).join('');
    
    
    const invoiceHTML = `
        <style>
            .invoice-document {
                width: 900px;
                transform: scale(var(--invoice-preview-scale, 0.72));
                transform-origin: top left;
                min-height: 0 !important;
                box-sizing: border-box;
            }

            .invoice-editable {
                cursor: text;
                border-radius: 3px;
                outline: 1px dashed transparent;
                outline-offset: 2px;
                transition: outline-color 0.15s, background 0.15s;
            }

            .invoice-editable:hover {
                outline-color: rgba(217, 119, 6, 0.55);
                background: rgba(254, 243, 199, 0.55);
            }

            .invoice-editable:focus {
                outline: 2px solid #f59e0b;
                background: #fffbeb;
            }

            @media print {
                .invoice-document {
                    width: 100%;
                    transform: none;
                }
            }
        </style>
        <div class="invoice-document" style="margin: 0; padding: 10px 14px; background: white; border: 2px solid ${heroStyles.edge}; display: flex; flex-direction: column;">
        <!-- Professional Invoice Header with Logo Badge -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; padding: 8px 8px 12px; border-bottom: 4px solid ${heroStyles.edge}; background: ${heroStyles.headerBackground}; border-radius: 8px;">
            <div style="display: flex; align-items: center; gap: 15px;">
                ${logoHtml}
                <div>
                    <div style="font-size: 24px; font-weight: 800; color: ${heroStyles.edge}; margin-bottom: 2px;" data-editable="${issuerNameField}">${escapeHtml(issuerName)}</div>
                    <div style="font-size: 13px; color: #0f766e; font-weight: 600;" data-editable="custom:tagline">${invoiceText('tagline', isPersonal ? '✓ Independent Professional Services' : '✓ Professional Services & Solutions')}</div>
                </div>
            </div>
            <div style="text-align: right;">
                <div style="font-size: 42px; font-weight: 800; color: ${heroStyles.accent}; letter-spacing: 3px; text-shadow: 0 2px 4px rgba(0,0,0,0.1);" data-editable="custom:documentTitle">${invoiceText('documentTitle', 'INVOICE')}</div>
                <div style="font-size: 11px; color: #475569; margin-top: 6px;">ID: <strong style="color: #1f2937; font-family: 'Courier New', monospace; letter-spacing: 1px;" data-editable="invoiceNumber">${escapeHtml(invoiceData.invoiceNumber)}</strong></div>
            </div>
        </div>

        <!-- Invoice Metadata with Enhanced Colors -->
        <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 20px; margin-bottom: 30px; padding: 18px; background: linear-gradient(135deg, #f0f9ff 0%, #f0fdf4 100%); border: 2px solid #3b82f6; border-radius: 8px;">
            <div>
                <div style="font-size: 11px; color: #0c4a6e; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;" data-editable="custom:invoiceDateLabel">${invoiceText('invoiceDateLabel', '🗓️ Invoice Date')}</div>
                <div style="font-size: 15px; color: #1a365d; font-weight: 700;">${formatDate(invoiceData.invoiceDate)}</div>
            </div>
            <div>
                <div style="font-size: 11px; color: #0c4a6e; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;" data-editable="custom:servicePeriodLabel">${invoiceText('servicePeriodLabel', '📅 Service Period')}</div>
                <div style="font-size: 15px; color: #1a365d; font-weight: 700;" data-editable="servicePeriod">${escapeHtml(invoiceData.servicePeriod)}</div>
            </div>
            <div>
                <div style="font-size: 11px; color: #065f46; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;" data-editable="custom:statusLabel">${invoiceText('statusLabel', '✓ Status')}</div>
                <div style="font-size: 13px; color: #ffffff; font-weight: 700; background: linear-gradient(135deg, #10b981 0%, #059669 100%); padding: 6px 12px; border-radius: 6px; display: inline-block; box-shadow: 0 2px 8px rgba(16, 185, 129, 0.3);" data-editable="custom:status">${invoiceText('status', 'PAYABLE')}</div>
            </div>
        </div>

        <!-- Company & Billing Information with Enhanced Colors -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 30px;">
            <div style="background: linear-gradient(135deg, #dbeafe 0%, #e0f2fe 100%); padding: 16px; border-left: 5px solid #0284c7; border-radius: 8px; border: 2px solid #0284c7;">
                <div style="font-size: 12px; font-weight: 800; color: #0c4a6e; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 12px;" data-editable="custom:fromHeading">${invoiceText('fromHeading', issuerCardHeading)}</div>
                <div style="font-size: 14px; color: #0c4a6e; font-weight: 700; margin-bottom: 4px;" data-editable="${issuerNameField}">${escapeHtml(issuerName)}</div>
                <div style="font-size: 12px; color: #164e63; margin-bottom: 8px; line-height: 1.6; font-weight: 500;" data-editable="companyAddress">${escapeHtml(invoiceData.companyAddress)}</div>
                <div style="border-top: 1px solid #0284c7; padding-top: 8px; margin-top: 8px;">
                    <div style="font-size: 11px; color: #0c4a6e; margin-bottom: 3px;"><strong data-editable="custom:companyEmailLabel">${invoiceText('companyEmailLabel', '📧 Email:')}</strong> <span style="color: #164e63;" data-editable="companyEmail">${escapeHtml(invoiceData.companyEmail)}</span></div>
                    <div style="font-size: 11px; color: #0c4a6e; margin-bottom: 3px;"><strong data-editable="custom:companyPhoneLabel">${invoiceText('companyPhoneLabel', '📞 Phone:')}</strong> <span style="color: #164e63;" data-editable="companyPhone">${escapeHtml(invoiceData.companyPhone)}</span></div>
                    ${issuerRegLine}
                </div>
            </div>
            
            <div style="background: linear-gradient(135deg, #dcfce7 0%, #dbeafe 100%); padding: 16px; border-left: 5px solid #10b981; border-radius: 8px; border: 2px solid #10b981;">
                <div style="font-size: 12px; font-weight: 800; color: #065f46; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 12px;" data-editable="custom:billToHeading">${invoiceText('billToHeading', '📥 BILL TO (Client)')}</div>
                <div style="font-size: 14px; color: #065f46; font-weight: 700; margin-bottom: 4px;" data-editable="billToName">${escapeHtml(invoiceData.billToName)}</div>
                <div style="font-size: 12px; color: #166534; margin-bottom: 8px; line-height: 1.6; font-weight: 500;" data-editable="billToAddress">${escapeHtml(invoiceData.billToAddress)}</div>
                <div style="border-top: 1px solid #10b981; padding-top: 8px; margin-top: 8px;">
                    <div style="font-size: 11px; color: #065f46; margin-bottom: 3px;"><strong data-editable="custom:billToEmailLabel">${invoiceText('billToEmailLabel', '📧 Email:')}</strong> <span style="color: #166534;" data-editable="billToEmail">${escapeHtml(invoiceData.billToEmail)}</span></div>
                    <div style="font-size: 11px; color: #065f46;"><strong data-editable="custom:billToCompanyLabel">${invoiceText('billToCompanyLabel', '🏢 Company Reg:')}</strong> <span style="color: #166534; font-family: 'Courier New', monospace;" data-editable="billToCompanyNum">${escapeHtml(invoiceData.billToCompanyNum)}</span></div>
                </div>
            </div>
        </div>
        
        <!-- Line Items Table -->
        <div style="margin-bottom: 25px;">
            <table style="width: 100%; border-collapse: collapse; background: white;">
                <thead>
                    <tr style="background: linear-gradient(135deg, #1e40af 0%, #0c4a6e 100%); color: white; box-shadow: 0 4px 8px rgba(30, 64, 175, 0.2);">
                        <th style="padding: 16px 12px; text-align: left; font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; width: 5%; border: 2px solid #1e40af;" data-editable="custom:numberHeader">${invoiceText('numberHeader', 'SNO')}</th>
                        <th style="padding: 16px 12px; text-align: left; font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; width: 55%; border: 2px solid #1e40af;" data-editable="custom:descriptionHeader">${invoiceText('descriptionHeader', 'SERVICE DESCRIPTION')}</th>
                        <th style="padding: 16px 12px; text-align: center; font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; width: 10%; border: 2px solid #1e40af;" data-editable="custom:quantityHeader">${invoiceText('quantityHeader', 'QTY')}</th>
                        <th style="padding: 16px 12px; text-align: right; font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; width: 15%; border: 2px solid #1e40af;" data-editable="custom:rateHeader">${invoiceText('rateHeader', `RATE (${currencyLabel})`)}</th>
                        <th style="padding: 16px 12px; text-align: right; font-weight: 800; font-size: 12px; text-transform: uppercase; letter-spacing: 0.5px; width: 15%; border: 2px solid #1e40af;" data-editable="custom:amountHeader">${invoiceText('amountHeader', `AMOUNT (${currencyLabel})`)}</th>
                    </tr>
                </thead>
                <tbody>
                    ${itemsHtml}
                </tbody>
            </table>
        </div>
        
        <!-- Amount Summary Section with Enhanced Colors -->
        <div style="display: grid; grid-template-columns: 1fr 300px; gap: 20px; margin-bottom: 25px;">
            <div></div>
            <div style="background: linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%); border: 2px solid #1e40af; border-radius: 10px; overflow: hidden; box-shadow: 0 4px 12px rgba(30, 64, 175, 0.15);">
                <div style="display: flex; justify-content: space-between; padding: 14px 16px; border-bottom: 2px solid #3b82f6; background: linear-gradient(90deg, #dbeafe 0%, white 100%);">
                    <span style="font-weight: 700; color: #1a365d; font-size: 13px;" data-editable="custom:subtotalLabel">${invoiceText('subtotalLabel', 'Subtotal')}</span>
                    <span style="font-weight: 800; color: #1a365d; font-size: 13px;">${currencySymbol}${totals.subtotal}</span>
                </div>
                <div style="display: flex; justify-content: space-between; padding: 14px 16px; border-bottom: 2px solid #3b82f6; background: white;">
                    <span style="font-weight: 700; color: #1a365d; font-size: 13px;" data-editable="custom:taxLabel">${invoiceText('taxLabel', 'GST 0% (Export)')}</span>
                    <span style="font-weight: 800; color: #1a365d; font-size: 13px;">${currencySymbol}${totals.gst}</span>
                </div>
                <div style="display: flex; justify-content: space-between; padding: 16px 16px; background: linear-gradient(135deg, #1e40af 0%, #0c4a6e 100%); color: white; box-shadow: 0 4px 8px rgba(30, 64, 175, 0.3);">
                    <span style="font-weight: 800; font-size: 15px; color: white;" data-editable="custom:totalLabel">${invoiceText('totalLabel', 'Grand Total')}</span>
                    <span style="font-weight: 800; font-size: 18px; letter-spacing: 0.5px; color: white;">${currencySymbol}${totals.grandTotal}</span>
                </div>
            </div>
        </div>

        <!-- Amount in Words -->
        <div style="background: linear-gradient(135deg, #fef3c7 0%, #fcd34d 100%); border-left: 5px solid #f59e0b; padding: 8px 12px; margin-bottom: 20px; margin-top: 0px; border-radius: 8px; border: 2px solid #f59e0b; box-shadow: 0 2px 8px rgba(245, 158, 11, 0.2);">
            <div style="font-size: 11px; color: #92400e; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px;" data-editable="custom:amountWordsLabel">${invoiceText('amountWordsLabel', '📝 Amount in Words')}</div>
            <div style="font-size: 13px; color: #78350f; font-weight: 700; font-style: italic; line-height: 1.3;">${amountWords}</div>
        </div>

        <!-- Bank Details Section with Enhanced Styling -->
        <div style="margin-bottom: 25px;">
            <div style="font-size: 13px; font-weight: 800; color: #1e40af; text-transform: uppercase; letter-spacing: 0.8px; margin-bottom: 14px;" data-editable="custom:bankHeading">${invoiceText('bankHeading', '💳 Bank Transfer Details')}</div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px;">
                <div style="background: linear-gradient(135deg, #dbeafe 0%, #e0f2fe 100%); padding: 14px; border: 2px solid #0284c7; border-radius: 8px; box-shadow: 0 2px 8px rgba(2, 132, 199, 0.2);">
                    <div style="font-size: 11px; font-weight: 800; color: #0c4a6e; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;" data-editable="custom:accountInformation">${invoiceText('accountInformation', 'Account Information')}</div>
                    <div style="font-size: 12px; color: #1a3a52; margin-bottom: 6px; font-weight: 600;"><strong style="color: #0c4a6e;" data-editable="custom:accountNameLabel">${invoiceText('accountNameLabel', 'Account Name:')}</strong></div>
                    <div style="font-size: 12px; color: #164e63; background: white; padding: 6px; border-radius: 4px; margin-bottom: 10px; border: 1px solid #0284c7; font-weight: 500;" data-editable="accountName">${escapeHtml(invoiceData.accountName)}</div>
                    
                    <div style="font-size: 12px; color: #1a3a52; margin-bottom: 6px; font-weight: 600;"><strong style="color: #0c4a6e;" data-editable="custom:accountNumberLabel">${invoiceText('accountNumberLabel', 'Account Number:')}</strong></div>
                    <div style="font-size: 13px; color: #164e63; background: white; padding: 6px; border-radius: 4px; margin-bottom: 10px; border: 1px solid #0284c7; font-family: 'Courier New', monospace; font-weight: 700; letter-spacing: 1px;" data-editable="accountNumber">${escapeHtml(invoiceData.accountNumber)}</div>
                    
                    <div style="font-size: 12px; color: #1a3a52; margin-bottom: 6px; font-weight: 600;"><strong style="color: #0c4a6e;" data-editable="custom:ifscLabel">${invoiceText('ifscLabel', 'IFSC Code:')}</strong></div>
                    <div style="font-size: 13px; color: #164e63; background: white; padding: 6px; border-radius: 4px; border: 1px solid #0284c7; font-family: 'Courier New', monospace; font-weight: 700; letter-spacing: 1px;" data-editable="ifscCode">${escapeHtml(invoiceData.ifscCode)}</div>
                </div>
                
                <div style="background: linear-gradient(135deg, #dcfce7 0%, #d1fae5 100%); padding: 14px; border: 2px solid #059669; border-radius: 8px; box-shadow: 0 2px 8px rgba(5, 150, 105, 0.2);">
                    <div style="font-size: 11px; font-weight: 800; color: #065f46; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;" data-editable="custom:bankInformation">${invoiceText('bankInformation', 'Bank Information')}</div>
                    <div style="font-size: 12px; color: #1a4f3d; margin-bottom: 6px; font-weight: 600;"><strong style="color: #065f46;" data-editable="custom:bankNameLabel">${invoiceText('bankNameLabel', 'Bank Name:')}</strong></div>
                    <div style="font-size: 12px; color: #166534; background: white; padding: 6px; border-radius: 4px; margin-bottom: 10px; border: 1px solid #059669; font-weight: 500;" data-editable="bankName">${escapeHtml(invoiceData.bankName)}</div>
                    
                    <div style="font-size: 12px; color: #1a4f3d; margin-bottom: 6px; font-weight: 600;"><strong style="color: #065f46;" data-editable="custom:branchLabel">${invoiceText('branchLabel', 'Branch:')}</strong></div>
                    <div style="font-size: 12px; color: #166534; background: white; padding: 6px; border-radius: 4px; margin-bottom: 10px; border: 1px solid #059669; font-weight: 500;" data-editable="bankBranch">${escapeHtml(invoiceData.bankBranch)}</div>
                    
                    <div style="font-size: 12px; color: #1a4f3d; margin-bottom: 6px; font-weight: 600;"><strong style="color: #065f46;" data-editable="custom:swiftLabel">${invoiceText('swiftLabel', 'SWIFT Code:')}</strong></div>
                    <div style="font-size: 13px; color: #166534; background: white; padding: 6px; border-radius: 4px; border: 1px solid #059669; font-family: 'Courier New', monospace; font-weight: 700; letter-spacing: 1px;" data-editable="swiftCode">${escapeHtml(invoiceData.swiftCode)}</div>
                </div>
            </div>
        </div>
        
        <!-- Terms & Notes Section with Enhanced Colors -->
        <div style="background: linear-gradient(135deg, #f3e8ff 0%, #fef3c7 100%); border-left: 5px solid #8b5cf6; padding: 14px 16px; margin-bottom: 20px; border-radius: 8px; border: 2px solid #8b5cf6; box-shadow: 0 2px 8px rgba(139, 92, 246, 0.2);">
            <div style="font-size: 12px; font-weight: 800; color: #5b21b6; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 10px;" data-editable="custom:termsHeading">${invoiceText('termsHeading', '⚠️ Important Terms & Conditions')}</div>
            <div style="font-size: 12px; color: #6b4226; line-height: 1.6; font-weight: 500;" data-editable="termsConditions">
                ${termsHtml}
            </div>
        </div>

        ${notesHtml}

        <!-- Divider -->
        <div style="border-top: 2px solid #e5e7eb; margin: 25px 0;"></div>

        <!-- Professional Footer with Clickable Link -->
        <div style="text-align: center; background: linear-gradient(135deg, #f0f9ff 0%, #f0fdf4 100%); padding: 16px; border-radius: 8px; border: 2px solid #3b82f6; margin-bottom: 20px;">
            <div style="font-size: 14px; font-weight: 700; color: #1e40af; margin-bottom: 6px;" data-editable="custom:footerHeading">${invoiceText('footerHeading', 'Thank you for your business!')}</div>
            <div style="font-size: 12px; color: #1a3a52; margin-bottom: 10px; font-weight: 500;" data-editable="thankYouMsg">${escapeHtml(invoiceData.thankYouMsg)}</div>
            <div style="font-size: 12px; color: #0c4a6e; margin-top: 10px; padding: 8px 12px; background: white; border-radius: 6px; border: 1px solid #0284c7; display: inline-block;">
                🌐 <a href="${safeUrl(invoiceData.website)}" style="color: #0284c7; text-decoration: none; font-weight: 700; cursor: pointer;" target="_blank" rel="noopener noreferrer">${escapeHtml(invoiceData.website)}</a>
            </div>
            <div style="font-size: 11px; color: #475569; margin-top: 12px;">
                © ${new Date().getFullYear()} ${escapeHtml(issuerName)}. All rights reserved.
            </div>
        </div>

        </div>
    `;
    
    document.getElementById('invoicePreview').innerHTML = invoiceHTML;
    enableInvoiceEditing();
    requestAnimationFrame(fitInvoicePreview);
}

// Print Invoice
function printInvoice() {
    syncInvoiceFromForm();
    if (!validateInvoice()) return;
    generateInvoice();
    switchTab('preview');
    window.print();
}

/**
 * Makes the invoice PDF in the browser (the live server cannot run a browser): the whole invoice
 * (900px wide) on one A4 page, shrunk evenly to fit. Resolves to a jsPDF document.
 */
async function renderInvoicePdf() {
    const element = document.getElementById('invoicePreview');
    const documentNode = element.querySelector('.invoice-document');
    const originalTransform = documentNode.style.transform;
    const originalWidth = documentNode.style.width;
    const originalHeight = element.style.height;

    const page = { w: 210, h: 297, side: 5, top: 3 }; // A4 in mm, with small margins
    const fitRatio = (page.h - 2 * page.top) / (page.w - 2 * page.side);

    documentNode.style.transform = 'none';
    element.style.height = 'auto';
    try {
        // Fill the page: the invoice is tall and narrow at 900px, which left wide side margins once
        // shrunk onto A4. Lay it out wider (its boxes and table stretch, the height barely changes)
        // until its shape matches the page. Capped, so very long invoices don't get tiny text.
        let layoutWidth = 900;
        for (let wTry = 900; wTry <= 1400; wTry += 20) {
            layoutWidth = wTry;
            documentNode.style.width = `${wTry}px`;
            if (documentNode.offsetHeight / wTry <= fitRatio) break;
        }
        documentNode.style.width = `${layoutWidth}px`;

        // Capture the invoice itself, not the preview box (which is narrower and would cut it off).
        // html2pdf lays its copy out at its page width, so that page is exactly layoutWidth px wide;
        // the PDF itself gets a normal A4 page below.
        const worker = html2pdf().set({
            margin: 0,
            image: { type: 'jpeg', quality: 0.98 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
            jsPDF: { orientation: 'portrait', unit: 'mm', format: [layoutWidth * 25.4 / 96, 2000] }
        }).from(documentNode);
        const canvas = await worker.toCanvas().get('canvas');
        const pdf = await worker.toPdf().get('pdf');
        // Replace html2pdf's page split with a single page holding the whole invoice
        pdf.addPage('a4', 'portrait');
        while (pdf.getNumberOfPages() > 1) pdf.deletePage(1);
        const scale = Math.min((page.w - 2 * page.side) / canvas.width, (page.h - 2 * page.top) / canvas.height);
        const w = canvas.width * scale;
        const h = canvas.height * scale;
        pdf.addImage(canvas.toDataURL('image/jpeg', 0.92), 'JPEG', (page.w - w) / 2, page.top, w, h);
        return pdf;
    } finally {
        documentNode.style.transform = originalTransform;
        documentNode.style.width = originalWidth;
        element.style.height = originalHeight;
        fitInvoicePreview();
    }
}

// Download as PDF
async function downloadPDF() {
    syncInvoiceFromForm();
    if (!validateInvoice()) return;
    generateInvoice();
    switchTab('preview');
    try {
        (await renderInvoicePdf()).save(`${invoiceData.invoiceNumber}.pdf`);
    } catch (error) {
        console.error('PDF error:', error);
        alert(`Could not create the PDF: ${error.message}`);
    }
}

// Email Functions
function openEmailModal() {
    syncInvoiceFromForm();
    if (!validateInvoice()) return;
    generateInvoice();
    switchTab('preview');
    const modal = document.getElementById('emailModal');
    modal.classList.remove('hidden');
    modal.classList.add('show');
    
    // Pre-fill with bill-to company email if available
    const billToEmail = invoiceData.billToEmail || '';
    document.getElementById('emailTo').value = billToEmail;
    document.getElementById('emailCC').value = '';
    document.getElementById('emailBCC').value = '';
    document.getElementById('recipientName').value = invoiceData.billToName;
    document.getElementById('emailStatus').innerHTML = '';
    document.getElementById('emailStatus').className = '';
}

function closeEmailModal() {
    const modal = document.getElementById('emailModal');
    modal.classList.add('hidden');
    modal.classList.remove('show');
    document.getElementById('emailStatus').innerHTML = '';
}

function showEmailStatus(message, type) {
    const statusDiv = document.getElementById('emailStatus');
    statusDiv.textContent = message;
    statusDiv.className = type;
}

async function sendInvoiceEmail() {
    const emailToInput = document.getElementById('emailTo').value.trim();
    const emailCCInput = document.getElementById('emailCC').value.trim();
    const emailBCCInput = document.getElementById('emailBCC').value.trim();
    const recipientName = document.getElementById('recipientName').value.trim();
    
    // Parse comma-separated emails
    const emailTo = emailToInput.split(',').map(email => email.trim()).filter(email => email.length > 0);
    const emailCC = emailCCInput.split(',').map(email => email.trim()).filter(email => email.length > 0);
    const emailBCC = emailBCCInput.split(',').map(email => email.trim()).filter(email => email.length > 0);
    
    if (emailTo.length === 0) {
        showEmailStatus('❌ Please enter at least one recipient email in "To" field', 'error');
        return;
    }
    
    // Validate all emails
    const allEmails = [...emailTo, ...emailCC, ...emailBCC];
    const invalidEmails = allEmails.filter(email => !isValidEmail(email));
    if (invalidEmails.length > 0) {
        showEmailStatus(`❌ Invalid email address(es): ${invalidEmails.join(', ')}`, 'error');
        return;
    }
    
    // Show loading status
    const totalRecipients = allEmails.length;
    const sendButton = document.getElementById('sendInvoiceButton');
    showEmailStatus(`⏳ Sending invoice to ${totalRecipients} recipient(s)...`, 'info');
    sendButton.disabled = true;
    
    try {
        const invoiceHTML = getCleanInvoiceHTML();
        const totals = calculateTotals();
        const amountWords = getAmountInWords(parseFloat(totals.grandTotal));
        // The PDF is made here, in the browser: the same file as "Download PDF"
        showEmailStatus('⏳ Preparing the invoice PDF...', 'info');
        const pdfDataUri = (await renderInvoicePdf()).output('datauristring');
        const pdfBase64 = String(pdfDataUri).split(',')[1] || '';
        if (!pdfBase64) throw new Error('Could not create the invoice PDF');
        showEmailStatus(`⏳ Sending invoice to ${totalRecipients} recipient(s)...`, 'info');

        // Send one email with To/CC/BCC
        const response = await fetch('/api/send-invoice', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                invoiceHTML: invoiceHTML,
                pdfBase64: pdfBase64,
                emailTo: emailTo,
                emailCC: emailCC,
                emailBCC: emailBCC,
                recipientName: recipientName,
                invoiceNumber: invoiceData.invoiceNumber,
                companyName: invoiceData.companyName,
                grandTotal: totals.grandTotal,
                amountInWords: amountWords,
                servicePeriod: invoiceData.servicePeriod
            })
        });
        
        const data = await response.json().catch(() => ({
            success: false,
            message: `Server returned HTTP ${response.status}`
        }));
        
        if (data.success) {
            showEmailStatus(`✅ Invoice sent successfully to ${totalRecipients} recipient(s)`, 'success');
            setTimeout(() => {
                closeEmailModal();
            }, 2000);
        } else {
            const errorMessage = data.message || 'Unknown error occurred';
            showEmailStatus(`❌ Failed to send invoice: ${errorMessage}`, 'error');
        }
    } catch (error) {
        showEmailStatus(`❌ Failed to process email request: ${error.message}`, 'error');
        console.error('Send email error:', error);
    } finally {
        sendButton.disabled = false;
    }
}

function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email.trim());
}

// Enable inline editing on invoice fields
function enableInvoiceEditing() {
    const invoicePreview = document.getElementById('invoicePreview');
    const editableFields = invoicePreview.querySelectorAll('[data-editable]');
    
    editableFields.forEach(field => {
        const fieldType = field.dataset.editable;
        field.contentEditable = 'true';
        field.classList.add('invoice-editable');
        field.setAttribute('role', 'textbox');
        field.setAttribute('tabindex', '0');
        field.setAttribute('aria-label', `Edit ${fieldType.replace(/([A-Z])/g, ' $1').replace(/-/g, ' ').toLowerCase()}`);
        field.setAttribute('title', 'Click to edit. Enter saves; Escape cancels.');
        
        field.addEventListener('blur', function() {
            const fieldType = this.dataset.editable;
            const newValue = this.innerText.trim();
            
            if (fieldType?.startsWith('custom:')) {
                invoiceData.customText = {
                    ...(invoiceData.customText || {}),
                    [fieldType.slice(7)]: newValue
                };
            } else if (fieldType && Object.hasOwn(invoiceData, fieldType)) {
                invoiceData[fieldType] = fieldType === 'termsConditions'
                    ? newValue.replace(/^✓\s*/gm, '')
                    : newValue;
                const formField = document.getElementById(fieldType);
                if (formField) formField.value = invoiceData[fieldType];
            } else if (fieldType && fieldType.startsWith('itemDesc-')) {
                const itemIndex = parseInt(fieldType.split('-')[1]);
                if (invoiceData.items[itemIndex]) {
                    invoiceData.items[itemIndex].description = newValue;
                }
            } else if (fieldType && fieldType.startsWith('itemQty-')) {
                const itemIndex = parseInt(fieldType.split('-')[1]);
                if (invoiceData.items[itemIndex]) {
                    const qtyNum = Math.max(0.01, parseFloat(newValue) || 1);
                    invoiceData.items[itemIndex].qty = qtyNum;
                }
            } else if (fieldType && fieldType.startsWith('itemRate-')) {
                const itemIndex = parseInt(fieldType.split('-')[1]);
                if (invoiceData.items[itemIndex]) {
                    // Remove currency symbol if present
                    const rateStr = newValue.replace(/[₹$€£]/g, '').trim();
                    const rateNum = Math.max(0, parseFloat(rateStr) || 0);
                    invoiceData.items[itemIndex].rate = rateNum;
                }
            }

            populateInvoiceForm();
            initializeItems();
            generateInvoice();
            saveInvoiceDraft();
        });
        
        field.addEventListener('keydown', function(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                this.blur();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                generateInvoice();
            }
        });

        field.addEventListener('paste', function(e) {
            e.preventDefault();
            const text = e.clipboardData.getData('text/plain');
            const selection = window.getSelection();
            if (!selection?.rangeCount) return;
            selection.deleteFromDocument();
            selection.getRangeAt(0).insertNode(document.createTextNode(text));
            selection.collapseToEnd();
        });
    });
}

function getCleanInvoiceHTML() {
    const container = document.getElementById('invoicePreview').cloneNode(true);
    container.querySelectorAll('[contenteditable]').forEach(field => {
        field.removeAttribute('contenteditable');
        field.removeAttribute('role');
        field.removeAttribute('tabindex');
        field.removeAttribute('title');
        field.classList.remove('invoice-editable');
    });
    const documentNode = container.querySelector('.invoice-document');
    if (documentNode) {
        documentNode.style.transform = 'none';
        documentNode.style.width = '900px';
    }

    // For email/PDF generation, return only the invoice document to avoid
    // preview wrapper padding/height styles introducing blank page space.
    return documentNode ? documentNode.outerHTML : container.innerHTML;
}

// Close modal when clicking outside of it
window.onclick = function(event) {
    const modal = document.getElementById('emailModal');
    if (event.target === modal) {
        closeEmailModal();
    }
}
