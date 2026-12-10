// Service Bill Generator Script

// Initialize billData
let billData = {
    companyName: 'MCHARV TECHLABS PRIVATE LIMITED',
    companyAddress: '# 53, Near Sharada School, Jayanna Layout, Attibele, Anekal, Bangalore - 562107',
    companyEmail: 'info@mcharvtechlabs.com',
    companyPhone: '+44 7775000667',
    companyGST: '33AARCM3890L1Z0',
    website: 'https://mcharvtechlabs.com/',
    billToName: '',
    billToEmail: '',
    billToAddress: '',
    billToPhone: '',
    billToCompanyName: '',
    billToCompanyNum: '',
    billNumber: '',
    billDate: new Date().toISOString().split('T')[0],
    servicePeriod: '',
    dueDate: '',
    accountName: 'MCHARV TECHLABS PRIVATE LIMITED',
    accountNumber: '4388650006646',
    bankName: 'ICICI Bank',
    bankBranch: 'Attibele',
    ifscCode: 'ICIC0004388',
    swiftCode: 'ICICNRB002',
    gstRate: 0,
    currency: 'INR',
    items: [
        {
            id: 1,
            description: 'Professional / Technical Consultancy Services',
            qty: 1,
            rate: 0.00
        }
    ]
};

// Utility: Convert number to words
function numberToWords(num) {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const teens = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion'];

    if (num === 0) return 'Zero';
    if (num < 0) return 'Minus ' + numberToWords(-num);

    let words = '';
    let scaleIndex = 0;

    while (num > 0) {
        if (num % 1000 !== 0) {
            words = convertHundreds(num % 1000) + (scales[scaleIndex] ? ' ' + scales[scaleIndex] + ' ' : '') + words;
        }
        num = Math.floor(num / 1000);
        scaleIndex++;
    }

    return words.trim();

    function convertHundreds(num) {
        let result = '';

        let hundred = Math.floor(num / 100);
        num %= 100;

        if (hundred > 0) result += ones[hundred] + ' Hundred ';

        if (num >= 10 && num < 20) {
            result += teens[num - 10];
        } else {
            let ten = Math.floor(num / 10);
            let one = num % 10;
            if (ten > 0) result += tens[ten] + ' ';
            if (one > 0) result += ones[one];
        }

        return result.trim();
    }
}

// Initialize on load
document.addEventListener('DOMContentLoaded', function() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('billDate').value = today;
    
    // Set default values
    document.getElementById('companyName').value = billData.companyName;
    document.getElementById('companyEmail').value = billData.companyEmail;
    document.getElementById('companyPhone').value = billData.companyPhone;
    document.getElementById('companyAddress').value = billData.companyAddress;
    document.getElementById('companyGST').value = billData.companyGST;
    document.getElementById('website').value = billData.website;
    document.getElementById('accountName').value = billData.accountName;
    document.getElementById('accountNumber').value = billData.accountNumber;
    document.getElementById('bankName').value = billData.bankName;
    document.getElementById('ifscCode').value = billData.ifscCode;
    document.getElementById('gstRate').value = billData.gstRate;
    
    generateBill();
});

// Switch Tabs Function
function switchTab(tabName) {
    const tabs = document.querySelectorAll('.content-tab');
    tabs.forEach(tab => tab.classList.remove('active'));
    
    const selectedTab = document.getElementById(`tab-${tabName}`);
    if (selectedTab) {
        selectedTab.classList.add('active');
    }
    
    const navTabs = document.querySelectorAll('.nav-tab');
    navTabs.forEach(tab => tab.classList.remove('active'));
    
    const activeNavTab = document.querySelector(`[data-tab="${tabName}"]`);
    if (activeNavTab) {
        activeNavTab.classList.add('active');
    }

    if (tabName === 'preview') {
        generateBill();
    }
}

// Update Company Information
function updateCompanyInfo() {
    billData.companyName = document.getElementById('companyName').value;
    billData.companyEmail = document.getElementById('companyEmail').value;
    billData.companyPhone = document.getElementById('companyPhone').value;
    billData.companyAddress = document.getElementById('companyAddress').value;
    billData.companyGST = document.getElementById('companyGST').value;
    billData.website = document.getElementById('website').value;
    billData.accountName = document.getElementById('accountName').value;
    billData.accountNumber = document.getElementById('accountNumber').value;
    billData.bankName = document.getElementById('bankName').value;
    billData.ifscCode = document.getElementById('ifscCode').value;
    
    showAlert('Company details updated!', 'success');
    generateBill();
}

// Update Bill Information
function updateBillInfo() {
    billData.billNumber = document.getElementById('billNumber').value;
    billData.billDate = document.getElementById('billDate').value;
    billData.servicePeriod = document.getElementById('servicePeriod').value;
    billData.dueDate = document.getElementById('dueDate').value;
    billData.billToName = document.getElementById('billToName').value;
    billData.billToEmail = document.getElementById('billToEmail').value;
    billData.billToAddress = document.getElementById('billToAddress').value;
    billData.billToPhone = document.getElementById('billToPhone').value;
    billData.billToCompanyName = document.getElementById('billToCompanyName').value;
    billData.billToCompanyNum = document.getElementById('billToCompanyNum').value;
    
    showAlert('Bill details updated!', 'success');
    generateBill();
}

// Add Item/Service
function addItem() {
    const description = document.getElementById('itemDescription').value;
    const qty = parseFloat(document.getElementById('itemQty').value) || 1;
    const rate = parseFloat(document.getElementById('itemRate').value) || 0;
    const gstRate = parseFloat(document.getElementById('gstRate').value) || 0;

    if (!description) {
        showAlert('Please enter a service description', 'error');
        return;
    }

    const id = Math.max(...billData.items.map(item => item.id), 0) + 1;
    
    billData.items.push({
        id: id,
        description: description,
        qty: qty,
        rate: rate,
        gstRate: gstRate
    });

    // Clear form
    document.getElementById('itemDescription').value = '';
    document.getElementById('itemQty').value = '1';
    document.getElementById('itemRate').value = '0.00';
    document.getElementById('gstRate').value = '0';

    renderItems();
    generateBill();
    showAlert('Service added!', 'success');
}

// Remove Item
function removeItem(id) {
    billData.items = billData.items.filter(item => item.id !== id);
    renderItems();
    generateBill();
    showAlert('Service removed!', 'success');
}

// Render Items Table
function renderItems() {
    const tbody = document.getElementById('itemsBody');
    tbody.innerHTML = '';

    billData.items.forEach(item => {
        const amount = item.qty * item.rate;
        const gstAmount = amount * (item.gstRate / 100);
        const total = amount + gstAmount;

        const row = document.createElement('tr');
        row.innerHTML = `
            <td>${item.description}</td>
            <td>${item.qty}</td>
            <td>₹${item.rate.toFixed(2)}</td>
            <td>${item.gstRate}%</td>
            <td>₹${total.toFixed(2)}</td>
            <td><button class="btn btn-danger" onclick="removeItem(${item.id})">Remove</button></td>
        `;
        tbody.appendChild(row);
    });

    updateTotals();
}

// Update Totals
function updateTotals() {
    let subtotal = 0;
    let totalGST = 0;

    billData.items.forEach(item => {
        const itemTotal = item.qty * item.rate;
        subtotal += itemTotal;
        totalGST += itemTotal * (item.gstRate / 100);
    });

    const grandTotal = subtotal + totalGST;

    document.getElementById('subtotal').textContent = `₹${subtotal.toFixed(2)}`;
    document.getElementById('gstAmount').textContent = `₹${totalGST.toFixed(2)}`;
    document.getElementById('grandTotal').textContent = `₹${grandTotal.toFixed(2)}`;
    document.getElementById('amountInWords').textContent = numberToWords(Math.floor(grandTotal)) + ' Rupees';
}

// Generate Bill HTML
function generateBill() {
    const subtotal = billData.items.reduce((sum, item) => sum + (item.qty * item.rate), 0);
    const totalGST = billData.items.reduce((sum, item) => sum + (item.qty * item.rate * (item.gstRate / 100)), 0);
    const grandTotal = subtotal + totalGST;

    const billHTML = `
        <div class="service-bill">
            <div class="bill-header">
                <div class="company-info">
                    <h1>${billData.companyName}</h1>
                    <p>${billData.companyAddress}</p>
                    <p>Email: ${billData.companyEmail}</p>
                    <p>Phone: ${billData.companyPhone}</p>
                    <p>GST: ${billData.companyGST}</p>
                    <p>Website: ${billData.website}</p>
                </div>
                <div class="bill-meta">
                    <div class="bill-meta-item">
                        <strong>Bill Number:</strong>
                        <span>${billData.billNumber || 'Not Set'}</span>
                    </div>
                    <div class="bill-meta-item">
                        <strong>Bill Date:</strong>
                        <span>${formatDate(billData.billDate)}</span>
                    </div>
                    <div class="bill-meta-item">
                        <strong>Service Period:</strong>
                        <span>${billData.servicePeriod || 'Not Set'}</span>
                    </div>
                    <div class="bill-meta-item">
                        <strong>Due Date:</strong>
                        <span>${billData.dueDate ? formatDate(billData.dueDate) : 'Not Set'}</span>
                    </div>
                </div>
            </div>

            <div class="bill-title">SERVICE BILL</div>

            <div class="bill-addresses">
                <div class="address-block">
                    <h4>BILL TO</h4>
                    <p><strong>${billData.billToName || 'Employee/Client Name'}</strong></p>
                    ${billData.billToCompanyName ? `<p>${billData.billToCompanyName}</p>` : ''}
                    <p>${billData.billToAddress || 'Address'}</p>
                    ${billData.billToPhone ? `<p>Phone: ${billData.billToPhone}</p>` : ''}
                    ${billData.billToEmail ? `<p>Email: ${billData.billToEmail}</p>` : ''}
                    ${billData.billToCompanyNum ? `<p>Company Reg: ${billData.billToCompanyNum}</p>` : ''}
                </div>

                <div class="address-block">
                    <h4>BILL FROM</h4>
                    <p><strong>${billData.companyName}</strong></p>
                    <p>${billData.companyAddress}</p>
                    <p>Phone: ${billData.companyPhone}</p>
                    <p>Email: ${billData.companyEmail}</p>
                    <p>GST: ${billData.companyGST}</p>
                </div>
            </div>

            <div class="bill-section">
                <div class="bill-section-title">NATURE OF SERVICES</div>
                <div class="items-summary">
                    <table>
                        <thead>
                            <tr>
                                <th>DESCRIPTION</th>
                                <th style="text-align: center;">QTY</th>
                                <th style="text-align: right;">RATE</th>
                                <th style="text-align: right;">AMOUNT</th>
                                <th style="text-align: right;">GST (%)</th>
                                <th style="text-align: right;">TOTAL</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${billData.items.map(item => {
                                const itemAmount = item.qty * item.rate;
                                const itemGST = itemAmount * (item.gstRate / 100);
                                const itemTotal = itemAmount + itemGST;
                                return `
                                    <tr>
                                        <td>${item.description}</td>
                                        <td style="text-align: center;">${item.qty}</td>
                                        <td style="text-align: right;">₹${item.rate.toFixed(2)}</td>
                                        <td style="text-align: right;">₹${itemAmount.toFixed(2)}</td>
                                        <td style="text-align: right;">${item.gstRate}%</td>
                                        <td style="text-align: right;">₹${itemTotal.toFixed(2)}</td>
                                    </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>

                    <div class="bill-totals">
                        <div class="total-line">
                            <span>Subtotal:</span>
                            <span>₹${subtotal.toFixed(2)}</span>
                        </div>
                        <div class="total-line">
                            <span>GST (Total):</span>
                            <span>₹${totalGST.toFixed(2)}</span>
                        </div>
                        <div class="total-line grand-total">
                            <span>GRAND TOTAL:</span>
                            <span>₹${grandTotal.toFixed(2)}</span>
                        </div>
                    </div>
                </div>
            </div>

            <div class="amount-words">
                Amount in Words: ${numberToWords(Math.floor(grandTotal))} Rupees Only
            </div>

            <div class="bill-footer">
                <h4>BANK DETAILS</h4>
                <table style="width: 100%; font-size: 12px;">
                    <tr>
                        <td><strong>Account Name:</strong> ${billData.accountName}</td>
                        <td><strong>Bank Name:</strong> ${billData.bankName}</td>
                    </tr>
                    <tr>
                        <td><strong>Account Number:</strong> ${billData.accountNumber}</td>
                        <td><strong>IFSC Code:</strong> ${billData.ifscCode}</td>
                    </tr>
                </table>

                <div class="signature-section">
                    <div class="signature-line">
                        <strong>Service Provider Signature</strong>
                    </div>
                    <div class="signature-line">
                        <strong>Client/Recipient Signature</strong>
                    </div>
                </div>

                <p style="text-align: center; font-size: 12px; color: #999; margin-top: 30px;">
                    This is a computer-generated document. No signature is required.
                </p>
            </div>
        </div>
    `;

    document.getElementById('billPreview').innerHTML = billHTML;
    renderItems();
}

// Download PDF
async function downloadPDF() {
    try {
        showAlert('Generating PDF...', 'loading');
        
        const billHTML = document.getElementById('billPreview').innerHTML;
        
        const response = await fetch('http://localhost:4003/api/generate-pdf', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ billHTML })
        });

        if (!response.ok) {
            const error = await response.json();
            throw new Error(error.message || 'Failed to generate PDF');
        }

        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `ServiceBill_${billData.billNumber || 'Document'}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);

        showAlert('PDF downloaded successfully!', 'success');
    } catch (error) {
        console.error('Error:', error);
        showAlert('Error: ' + error.message, 'error');
    }
}

// Send Bill via Email
async function sendBill() {
    try {
        const emailTo = document.getElementById('recipientEmail').value;
        const ccEmails = document.getElementById('ccEmail').value;
        const bccEmails = document.getElementById('bccEmail').value;

        if (!emailTo) {
            showAlert('Please enter recipient email', 'error');
            return;
        }

        // Parse email addresses
        const toArray = emailTo.split(',').map(e => e.trim()).filter(e => e);
        const ccArray = ccEmails ? ccEmails.split(',').map(e => e.trim()).filter(e => e) : [];
        const bccArray = bccEmails ? bccEmails.split(',').map(e => e.trim()).filter(e => e) : [];

        showAlert('Sending service bill...', 'loading');

        const billHTML = document.getElementById('billPreview').innerHTML;
        const subtotal = billData.items.reduce((sum, item) => sum + (item.qty * item.rate), 0);
        const totalGST = billData.items.reduce((sum, item) => sum + (item.qty * item.rate * (item.gstRate / 100)), 0);
        const grandTotal = subtotal + totalGST;

        const response = await fetch('http://localhost:4003/api/send-bill', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                billHTML,
                emailTo: toArray,
                emailCC: ccArray,
                emailBCC: bccArray,
                recipientName: billData.billToName,
                billNumber: billData.billNumber,
                companyName: billData.companyName,
                grandTotal: `₹${grandTotal.toFixed(2)}`,
                amountInWords: numberToWords(Math.floor(grandTotal)) + ' Rupees',
                servicePeriod: billData.servicePeriod
            })
        });

        const result = await response.json();

        if (response.ok) {
            showAlert('Service bill sent successfully!', 'success');
            // Clear email fields
            document.getElementById('recipientEmail').value = '';
            document.getElementById('ccEmail').value = '';
            document.getElementById('bccEmail').value = '';
        } else {
            throw new Error(result.message || 'Failed to send bill');
        }
    } catch (error) {
        console.error('Error:', error);
        showAlert('Error: ' + error.message, 'error');
    }
}

// Format Date
function formatDate(dateString) {
    if (!dateString) return 'N/A';
    const options = { year: 'numeric', month: 'long', day: 'numeric' };
    return new Date(dateString).toLocaleDateString('en-IN', options);
}

// Show Alert
function showAlert(message, type = 'info') {
    const statusDiv = document.getElementById('sendStatus');
    if (statusDiv) {
        statusDiv.textContent = message;
        statusDiv.className = `status-message ${type}`;
        
        if (type !== 'loading') {
            setTimeout(() => {
                statusDiv.className = 'status-message';
            }, 4000);
        }
    } else {
        // Fallback to browser alert
        if (type === 'error') {
            alert('Error: ' + message);
        } else {
            alert(message);
        }
    }
}
