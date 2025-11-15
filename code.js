// ============================================
// PEHR SECURE PRESCRIPTION SYSTEM v7.0
// 100% Complete Working Implementation
// ============================================

// --- Configuration ---
const SPREADSHEET_ID = '1iK_jcMEhBiLN0EX0mrrPhp4NPgecST_ehfBV3SSm1EI';
const DEFAULT_UNIT_PRICE = 10.00;

// --- Sheet Names ---
const SHEET_NAMES = {
  CONFIG: 'Config',
  USERS: 'Users',
  AFFILIATES: 'Affiliates',
  PATIENTS: 'Patients',
  DRUGS: 'Drugs',
  PRESCRIPTIONS: 'Prescriptions',
  PRESCRIPTION_LINES: 'PrescriptionLines',
  SYSTEM_LOG: 'SystemLog',
  PAYMENTS: 'Payments',
  STRIPE_TRANSACTIONS: 'StripeTransactions',
  DRUG_CATEGORIES: 'DrugCategories',
  QUANTITY_PRICING: 'QuantityPricing'
};

// --- Column Mapping ---
const COLUMN_MAP = {
  USERS: {
    ID: 0, NAME: 1, EMAIL: 2, ROLE: 3, DATABASE_ID: 4, STATUS: 5, PRICING_TIER: 6, LOCATION: 7
  },
  AFFILIATES: {
    ID: 0, NAME: 1, EMAIL: 2, LOGO: 3, COLOR: 4, IS_ACTIVE: 5, ADDRESS: 6, PHONE: 7, LICENSE: 8
  },
  PATIENTS: {
    ID: 0, AFFILIATE_ID: 1, FULL_NAME: 2, DOB: 3, PHONE: 4, 
    STREET: 5, CITY: 6, STATE: 7, ZIP: 8, NOTES: 9, CREATED_AT: 10, CREATED_BY: 11, LOCATION: 12
  },
  DRUGS: {
    ID: 0, NAME: 1, DESCRIPTION: 2, CATEGORY_ID: 3, IS_ACTIVE: 4, CREATED_BY: 5, IS_CUSTOM: 6,
    TIER_1_PRICE: 7, PREMIER_PRICE: 8, APPROVAL_STATUS: 9
  },
  DRUG_CATEGORIES: {
    ID: 0, NAME: 1, DESCRIPTION: 2, IS_ACTIVE: 3
  },
  QUANTITY_PRICING: {
    ID: 0, DRUG_ID: 1, PRICING_TIER: 2, MIN_QTY: 3, MAX_QTY: 4, PRICE: 5
  },
  PRESCRIPTIONS: {
    RX_ID: 0, AFFILIATE_ID: 1, PATIENT_ID: 2, DATE_TIME: 3, SHIP_TO: 4,
    BILLING_TYPE: 5, SIGNATURE: 6, SIGNATURE_TYPE: 7, DIGITAL_SIGNATURE: 8,
    INSTRUCTIONS: 9, NOTES: 10, TOTAL: 11, STATUS: 12, PDF_URL: 13, 
    EMAIL_STATUS: 14, PAYMENT_STATUS: 15, STRIPE_PAYMENT_INTENT_ID: 16, FAX_STATUS: 17
  },
  PRESCRIPTION_LINES: {
    LINE_ID: 0, RX_ID: 1, DRUG_ID: 2, DRUG_NAME: 3, QUANTITY: 4, UNIT_PRICE: 5,
    LINE_TOTAL: 6, PRICE_SOURCE: 7, INSTRUCTIONS: 8, COMMENTS: 9
  },
  PAYMENTS: {
    PAYMENT_ID: 0, RX_ID: 1, AMOUNT: 2, CURRENCY: 3, STATUS: 4,
    CREATED_AT: 5, UPDATED_AT: 6, STRIPE_PAYMENT_INTENT_ID: 7, 
    STRIPE_CLIENT_SECRET: 8, CUSTOMER_EMAIL: 9, AFFILIATE_ID: 10
  },
  STRIPE_TRANSACTIONS: {
    TRANSACTION_ID: 0, RX_ID: 1, STRIPE_PAYMENT_INTENT_ID: 2, AMOUNT: 3,
    CURRENCY: 4, STATUS: 5, CREATED_AT: 6, UPDATED_AT: 7,
    CUSTOMER_EMAIL: 8, DESCRIPTION: 9, REFUND_STATUS: 10, REFUND_AMOUNT: 11
  }
};

// ============================================
// CORE SYSTEM FUNCTIONS
// ============================================

const scriptCache = CacheService.getScriptCache();
const CACHE_EXPIRATION_SECONDS = 3600;

function getSpreadsheet_() {
  try {
    let ss = SpreadsheetApp.getActiveSpreadsheet();
    if (ss && ss.getId() === SPREADSHEET_ID) {
      return ss;
    }
    return SpreadsheetApp.openById(SPREADSHEET_ID);
  } catch (error) {
    console.error(`CRITICAL: Failed to open Spreadsheet: ${SPREADSHEET_ID}`, error);
    throw new Error(`Could not access the spreadsheet. Ensure ID is correct and permissions are granted.`);
  }
}

function getSheet_(ss, name) {
  try {
    const sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error(`Sheet "${name}" not found.`);
    return sheet;
  } catch (error) {
    console.error(`Error getting sheet "${name}":`, error);
    throw error;
  }
}

function getConfig(key) {
  const cacheKey = `config_${key}`;
  const cachedValue = scriptCache.get(cacheKey);
  if (cachedValue !== null) return cachedValue;

  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.CONFIG);
    const data = sheet.getRange("A2:C").getValues();
    for (let i = 0; i < data.length; i++) {
      if (data[i][0] === key) {
        const value = String(data[i][1]);
        scriptCache.put(cacheKey, value, CACHE_EXPIRATION_SECONDS);
        return value;
      }
    }
    return null;
  } catch (error) { 
    console.error(`Error getting config key "${key}":`, error); 
    return null; 
  }
}

// ============================================
// DASHBOARD DATA - YANGI FUNKSIYA
// ============================================

function getDashboardData(affiliateId) {
  try {
    const patients = getPatients(affiliateId);
    const prescriptions = getPrescriptions(affiliateId);
    const drugs = getDrugs();
    
    // Calculate revenue from completed prescriptions
    let revenue = 0;
    prescriptions.forEach(rx => {
      if (rx.status === 'Completed' && rx.paymentStatus === 'paid') {
        revenue += rx.total;
      }
    });
    
    // Get recent prescriptions (last 5)
    const recentPrescriptions = prescriptions
      .sort((a, b) => new Date(b.dateTime) - new Date(a.dateTime))
      .slice(0, 5);
    
    return {
      patientsCount: patients.length,
      prescriptionsCount: prescriptions.length,
      drugsCount: drugs.length,
      revenue: revenue,
      recentPrescriptions: recentPrescriptions
    };
  } catch (error) {
    console.error('Error getting dashboard data:', error);
    return {
      patientsCount: 0,
      prescriptionsCount: 0,
      drugsCount: 0,
      revenue: 0,
      recentPrescriptions: []
    };
  }
}

// ============================================
// PATIENT MANAGEMENT - COMPLETE ADDRESS FIELDS
// ============================================

function createPatient(patientData) {
  try {
    if (!patientData?.fullName || !patientData.dob || !patientData.phone || !patientData.street) { 
      throw new Error('Missing required fields.'); 
    }
    
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS); 
    const user = getCurrentUser(); 
    const id = generateId('PAT'); 
    const ts = new Date();
    
    sheet.appendRow([ 
      id, 
      user.affiliate.id, 
      patientData.fullName.trim(), 
      patientData.dob.trim(), 
      patientData.phone.trim(), 
      patientData.street.trim(), 
      patientData.city?.trim() || '', 
      patientData.state?.trim() || '', 
      patientData.zip?.trim() || '', 
      patientData.notes?.trim() || '', 
      ts, 
      user.email,
      user.user?.location || 'Default'
    ]);
    
    SpreadsheetApp.flush(); 
    
    logAction('Patient', id, 'CREATE', { affId: user.affiliate.id, name: patientData.fullName });
    return { success: true, patientId: id, message: 'Patient created.' };
    
  } catch (error) { 
    console.error('Error createPatient:', error); 
    logAction('Patient', 'NEW', 'CREATE_FAILED', { err: error.message, data: patientData }); 
    throw new Error(`Create patient failed: ${error.message}`); 
  }
}

function getPatients(affiliateId) {
  let user; 
  try { 
    user = getCurrentUser(); 
    if (user.affiliate.id !== affiliateId) throw new Error("Affiliate mismatch."); 
  } catch (e) { 
    logAction('Patient', affiliateId, 'GET_DENIED', { reqBy: getCurrentUserEmail_(), err: e.message }); 
    throw new Error("Access Denied."); 
  }
  
  try {
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS); 
    const data = sheet.getDataRange().getValues(); 
    const patients = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i]; 
      if (!row || row.length <= COLUMN_MAP.PATIENTS.CREATED_BY || 
          (row[COLUMN_MAP.PATIENTS.AFFILIATE_ID] ? row[COLUMN_MAP.PATIENTS.AFFILIATE_ID].toString().trim() : '') !== affiliateId) continue;
      
      // Location-based filtering for non-admin users
      if (!user.isAdmin && user.user?.location && row[COLUMN_MAP.PATIENTS.LOCATION] !== user.user.location) {
        continue;
      }
      
      let dobFmt = row[COLUMN_MAP.PATIENTS.DOB]; 
      if (dobFmt instanceof Date) {
        dobFmt = Utilities.formatDate(dobFmt, Session.getScriptTimeZone(), 'yyyy-MM-dd');
      } else if (dobFmt) {
        try { 
          dobFmt = Utilities.formatDate(new Date(dobFmt), Session.getScriptTimeZone(), 'yyyy-MM-dd'); 
        } catch (e) {}
      }
      
      let crtFmt = row[COLUMN_MAP.PATIENTS.CREATED_AT]; 
      if (crtFmt instanceof Date) crtFmt = crtFmt.toISOString();
      
      patients.push({ 
        id: row[COLUMN_MAP.PATIENTS.ID] || '',
        affiliateId: row[COLUMN_MAP.PATIENTS.AFFILIATE_ID] || '',
        fullName: row[COLUMN_MAP.PATIENTS.FULL_NAME] || '',
        dob: dobFmt || '',
        phone: row[COLUMN_MAP.PATIENTS.PHONE] || '',
        street: row[COLUMN_MAP.PATIENTS.STREET] || '',
        city: row[COLUMN_MAP.PATIENTS.CITY] || '',
        state: row[COLUMN_MAP.PATIENTS.STATE] || '',
        zip: row[COLUMN_MAP.PATIENTS.ZIP] || '',
        notes: row[COLUMN_MAP.PATIENTS.NOTES] || '',
        createdAt: crtFmt || '',
        createdBy: row[COLUMN_MAP.PATIENTS.CREATED_BY] || '',
        location: row[COLUMN_MAP.PATIENTS.LOCATION] || ''
      });
    }
    
    return patients;
  } catch (error) { 
    console.error(`Error getPatients (${affiliateId}):`, error); 
    logAction('Patient', affiliateId, 'GET_ERROR', { err: error.message }); 
    return []; 
  }
}

function searchPatients(affiliateId, searchTerm) {
  try {
    const patients = getPatients(affiliateId);
    if (!searchTerm || searchTerm.length < 2) return patients;
    
    const searchLower = searchTerm.toLowerCase();
    return patients.filter(patient => 
      patient.fullName.toLowerCase().includes(searchLower) ||
      patient.dob.includes(searchTerm) ||
      patient.phone.includes(searchTerm)
    );
  } catch (error) {
    console.error('Error searching patients:', error);
    return [];
  }
}

function updatePatient(patientId, patientData) {
  try {
    const user = getCurrentUser();
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS);
    const data = sheet.getDataRange().getValues();
    
    let found = false;
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row && row[COLUMN_MAP.PATIENTS.ID] === patientId && 
          row[COLUMN_MAP.PATIENTS.AFFILIATE_ID] === user.affiliate.id) {
        
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.FULL_NAME + 1).setValue(patientData.fullName);
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.DOB + 1).setValue(patientData.dob);
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.PHONE + 1).setValue(patientData.phone);
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.STREET + 1).setValue(patientData.street);
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.CITY + 1).setValue(patientData.city || '');
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.STATE + 1).setValue(patientData.state || '');
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.ZIP + 1).setValue(patientData.zip || '');
        sheet.getRange(i + 1, COLUMN_MAP.PATIENTS.NOTES + 1).setValue(patientData.notes || '');
        
        found = true;
        break;
      }
    }
    
    if (found) {
      SpreadsheetApp.flush();
      clearAllCaches();
      logAction('Patient', patientId, 'UPDATE', { user: user.email });
      return { success: true, message: 'Patient updated successfully' };
    } else {
      throw new Error('Patient not found or access denied');
    }
  } catch (error) {
    console.error('Error updating patient:', error);
    throw error;
  }
}

// ============================================
// DRUG CATEGORY MANAGEMENT
// ============================================

function getDrugCategories() {
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUG_CATEGORIES);
    const data = sheet.getDataRange().getValues();
    const categories = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row && row.length > COLUMN_MAP.DRUG_CATEGORIES.IS_ACTIVE && row[COLUMN_MAP.DRUG_CATEGORIES.ID]) {
        const isActive = row[COLUMN_MAP.DRUG_CATEGORIES.IS_ACTIVE] === true || 
                        String(row[COLUMN_MAP.DRUG_CATEGORIES.IS_ACTIVE]).toUpperCase() === 'TRUE';
        
        if (isActive) {
          categories.push({
            id: row[COLUMN_MAP.DRUG_CATEGORIES.ID],
            name: row[COLUMN_MAP.DRUG_CATEGORIES.NAME] || '',
            description: row[COLUMN_MAP.DRUG_CATEGORIES.DESCRIPTION] || ''
          });
        }
      }
    }
    
    return categories;
  } catch (error) {
    console.error('Error getting drug categories:', error);
    return [];
  }
}

function createDrugCategory(categoryData) {
  const admin = _ensureAdmin();
  try {
    if (!categoryData?.name) {
      throw new Error('Category name is required');
    }
    
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUG_CATEGORIES);
    const id = generateId('CAT_');
    
    sheet.appendRow([
      id,
      categoryData.name.trim(),
      categoryData.description?.trim() || '',
      true
    ]);
    
    SpreadsheetApp.flush();
    clearAllCaches();
    
    logAction('DrugCategory', id, 'ADMIN_CREATE', { admin: admin.email, data: categoryData });
    return { success: true, categoryId: id, message: 'Drug category created successfully' };
  } catch (error) {
    console.error('Error creating drug category:', error);
    throw error;
  }
}

// ============================================
// DRUG MANAGEMENT - COMPLETE WITH CATEGORIES & PRICING
// ============================================

function getDrugs(categoryId = null) {
  const cacheKey = categoryId ? `drugs_category_${categoryId}` : 'all_drugs_v4';
  const cached = scriptCache.get(cacheKey); 
  if (cached) { 
    try { 
      return JSON.parse(cached); 
    } catch(e){
      console.error('Cache parse error, fetching fresh data');
    }
  }
  
  try {
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.DRUGS); 
    const data = sheet.getDataRange().getValues(); 
    const drugs = [];
    
    for (let i = 1; i < data.length; i++) { 
      const row = data[i];
      if (row && row.length > 0 && row[COLUMN_MAP.DRUGS.ID] && row[COLUMN_MAP.DRUGS.ID].toString().trim() !== '') { 
        const isActive = row[COLUMN_MAP.DRUGS.IS_ACTIVE] === true || 
                        String(row[COLUMN_MAP.DRUGS.IS_ACTIVE]).toUpperCase() === 'TRUE';
        
        // Filter by category if specified
        if (categoryId && row[COLUMN_MAP.DRUGS.CATEGORY_ID] !== categoryId) {
          continue;
        }
        
        if (isActive) {
          drugs.push({ 
            id: row[COLUMN_MAP.DRUGS.ID].toString().trim(),
            name: row[COLUMN_MAP.DRUGS.NAME]?.toString().trim() || 'Unknown',
            description: row[COLUMN_MAP.DRUGS.DESCRIPTION]?.toString().trim() || '',
            categoryId: row[COLUMN_MAP.DRUGS.CATEGORY_ID] || '',
            isActive: true,
            createdBy: row[COLUMN_MAP.DRUGS.CREATED_BY] || '',
            isCustom: row[COLUMN_MAP.DRUGS.IS_CUSTOM] === true || 
                     String(row[COLUMN_MAP.DRUGS.IS_CUSTOM]).toUpperCase() === 'TRUE',
            tier1Price: parseFloat(row[COLUMN_MAP.DRUGS.TIER_1_PRICE]) || 0,
            premierPrice: parseFloat(row[COLUMN_MAP.DRUGS.PREMIER_PRICE]) || 0,
            approvalStatus: row[COLUMN_MAP.DRUGS.APPROVAL_STATUS] || 'pending'
          });
        }
      } 
    }
    
    scriptCache.put(cacheKey, JSON.stringify(drugs), CACHE_EXPIRATION_SECONDS);
    return drugs;
  } catch (error) { 
    console.error('Error getDrugs:', error); 
    return []; 
  }
}

function searchDrugs(searchTerm, categoryId = null) {
  try {
    const drugs = getDrugs(categoryId);
    if (!searchTerm || searchTerm.length < 2) return drugs;
    
    const searchLower = searchTerm.toLowerCase();
    return drugs.filter(drug => 
      drug.name.toLowerCase().includes(searchLower) ||
      drug.description.toLowerCase().includes(searchLower)
    );
  } catch (error) {
    console.error('Error searching drugs:', error);
    return [];
  }
}

function createDrug(drugData) {
  const user = getCurrentUser();
  try {
    if (!drugData?.name) {
      throw new Error('Drug name is required');
    }
    
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUGS);
    const id = generateId('DRG');
    
    // Check if user is admin or creating custom drug
    const isAdmin = user.isAdmin;
    const isCustom = !isAdmin; // Non-admin users create custom drugs
    
    sheet.appendRow([
      id,
      drugData.name.trim(),
      drugData.description?.trim() || '',
      drugData.categoryId || '',
      true,
      user.email,
      isCustom,
      parseFloat(drugData.tier1Price) || 0,
      parseFloat(drugData.premierPrice) || 0,
      isCustom ? 'pending_review' : 'approved'
    ]);
    
    SpreadsheetApp.flush();
    clearAllCaches();
    
    // Send email notification to admin for custom drugs
    if (isCustom) {
      try {
        const adminEmail = getConfig('ADMIN_EMAIL') || 'admin@pehrusa.com';
        const companyName = getConfig('COMPANY_NAME') || 'PEHR Pharmacy';
        
        MailApp.sendEmail({
          to: adminEmail,
          subject: 'New Custom Drug Added - Requires Review',
          body: `A new custom drug has been added by ${user.email}:\n\n` +
                `Drug Name: ${drugData.name}\n` +
                `Description: ${drugData.description || 'N/A'}\n` +
                `Category: ${drugData.categoryId || 'N/A'}\n\n` +
                `Please review and add to the main database if appropriate.\n\n` +
                `Company: ${companyName}`
        });
        
        logAction('Drug', id, 'CUSTOM_DRUG_NOTIFICATION_SENT', {
          user: user.email,
          admin: adminEmail
        });
      } catch (emailError) {
        console.error('Error sending notification email:', emailError);
      }
    }
    
    logAction('Drug', id, isAdmin ? 'ADMIN_CREATE' : 'USER_CREATE_CUSTOM', {
      user: user.email,
      data: drugData,
      isCustom: isCustom
    });
    
    return { 
      success: true, 
      drugId: id, 
      message: isCustom ? 
        'Custom drug added successfully. Admin will review for main database inclusion.' : 
        'Drug added to main database successfully.' 
    };
  } catch (error) {
    console.error('Error creating drug:', error);
    throw error;
  }
}

function updateDrug(drugId, drugData) {
  const user = getCurrentUser();
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUGS);
    const data = sheet.getDataRange().getValues();
    
    let found = false;
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row && row[COLUMN_MAP.DRUGS.ID] === drugId) {
        // Check permissions - admin can edit all, users can only edit their custom drugs
        const isCustom = row[COLUMN_MAP.DRUGS.IS_CUSTOM] === true || 
                        String(row[COLUMN_MAP.DRUGS.IS_CUSTOM]).toUpperCase() === 'TRUE';
        const createdBy = row[COLUMN_MAP.DRUGS.CREATED_BY];
        
        if (!user.isAdmin && (!isCustom || createdBy !== user.email)) {
          throw new Error('You can only edit your own custom drugs');
        }
        
        sheet.getRange(i + 1, COLUMN_MAP.DRUGS.NAME + 1).setValue(drugData.name);
        sheet.getRange(i + 1, COLUMN_MAP.DRUGS.DESCRIPTION + 1).setValue(drugData.description || '');
        sheet.getRange(i + 1, COLUMN_MAP.DRUGS.CATEGORY_ID + 1).setValue(drugData.categoryId || '');
        
        // Only admin can update pricing and approval status
        if (user.isAdmin) {
          sheet.getRange(i + 1, COLUMN_MAP.DRUGS.TIER_1_PRICE + 1).setValue(parseFloat(drugData.tier1Price) || 0);
          sheet.getRange(i + 1, COLUMN_MAP.DRUGS.PREMIER_PRICE + 1).setValue(parseFloat(drugData.premierPrice) || 0);
          if (drugData.approvalStatus) {
            sheet.getRange(i + 1, COLUMN_MAP.DRUGS.APPROVAL_STATUS + 1).setValue(drugData.approvalStatus);
          }
        }
        
        found = true;
        break;
      }
    }
    
    if (found) {
      SpreadsheetApp.flush();
      clearAllCaches();
      logAction('Drug', drugId, 'UPDATE', { user: user.email });
      return { success: true, message: 'Drug updated successfully' };
    } else {
      throw new Error('Drug not found');
    }
  } catch (error) {
    console.error('Error updating drug:', error);
    throw error;
  }
}

function approveCustomDrug(drugId) {
  const admin = _ensureAdmin();
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUGS);
    const data = sheet.getDataRange().getValues();
    
    let found = false;
    let creatorEmail = null;
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (row && row[COLUMN_MAP.DRUGS.ID] === drugId) {
        // Save creator email before updating
        creatorEmail = row[COLUMN_MAP.DRUGS.CREATED_BY];
        
        // Remove custom flag and mark as approved
        sheet.getRange(i + 1, COLUMN_MAP.DRUGS.IS_CUSTOM + 1).setValue(false);
        sheet.getRange(i + 1, COLUMN_MAP.DRUGS.APPROVAL_STATUS + 1).setValue('approved');
        
        found = true;
        break;
      }
    }
    
    if (found) {
      SpreadsheetApp.flush();
      clearAllCaches();
      
      // Notify the original creator
      try {
        if (creatorEmail) {
          MailApp.sendEmail({
            to: creatorEmail,
            subject: 'Your Custom Drug Has Been Approved',
            body: `Your custom drug has been reviewed and approved by the administrator.\n\n` +
                  `It has been added to the main drug database and is now available for all users.\n\n` +
                  `Thank you for your contribution!`
          });
        }
      } catch (emailError) {
        console.error('Error sending approval notification:', emailError);
      }
      
      logAction('Drug', drugId, 'ADMIN_APPROVE_CUSTOM', { admin: admin.email });
      return { success: true, message: 'Custom drug approved and added to main database' };
    } else {
      throw new Error('Drug not found');
    }
  } catch (error) {
    console.error('Error approving custom drug:', error);
    throw error;
  }
}

function getUserCustomDrugs() {
  const user = getCurrentUser();
  try {
    const allDrugs = getDrugs();
    return allDrugs.filter(drug => 
      drug.isCustom && drug.createdBy === user.email
    );
  } catch (error) {
    console.error('Error getting user custom drugs:', error);
    return [];
  }
}

function getPendingCustomDrugs() {
  const admin = _ensureAdmin();
  try {
    const allDrugs = getDrugs();
    return allDrugs.filter(drug => 
      drug.isCustom && drug.approvalStatus === 'pending_review'
    );
  } catch (error) {
    console.error('Error getting pending custom drugs:', error);
    return [];
  }
}

// ============================================
// QUANTITY-BASED PRICING SYSTEM
// ============================================

function getQuantityBasedPrice(drugId, pricingTier, quantity) {
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.QUANTITY_PRICING);
    const data = sheet.getDataRange().getValues();
    
    let bestPrice = null;
    let bestMinQty = -1;
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length <= COLUMN_MAP.QUANTITY_PRICING.PRICE) continue;
      
      if (row[COLUMN_MAP.QUANTITY_PRICING.DRUG_ID] === drugId && 
          row[COLUMN_MAP.QUANTITY_PRICING.PRICING_TIER] === pricingTier) {
        
        const minQty = parseInt(row[COLUMN_MAP.QUANTITY_PRICING.MIN_QTY]) || 0;
        const maxQty = (row[COLUMN_MAP.QUANTITY_PRICING.MAX_QTY] === '' || row[COLUMN_MAP.QUANTITY_PRICING.MAX_QTY] === null) ? 
                      Infinity : parseInt(row[COLUMN_MAP.QUANTITY_PRICING.MAX_QTY]);
        const price = parseFloat(row[COLUMN_MAP.QUANTITY_PRICING.PRICE]);
        
        if (quantity >= minQty && quantity <= maxQty && minQty > bestMinQty) {
          bestPrice = price;
          bestMinQty = minQty;
        }
      }
    }
    
    return bestPrice;
  } catch (error) {
    console.error('Error getting quantity-based price:', error);
    return null;
  }
}

function addQuantityPricing(pricingData) {
  const admin = _ensureAdmin();
  try {
    if (!pricingData?.drugId || !pricingData.pricingTier || pricingData.minQty === undefined || pricingData.price === undefined) {
      throw new Error('Missing required pricing data');
    }
    
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.QUANTITY_PRICING);
    const id = generateId('QPR_');
    
    sheet.appendRow([
      id,
      pricingData.drugId,
      pricingData.pricingTier,
      parseInt(pricingData.minQty),
      pricingData.maxQty ? parseInt(pricingData.maxQty) : '',
      parseFloat(pricingData.price)
    ]);
    
    SpreadsheetApp.flush();
    clearAllCaches();
    
    logAction('QuantityPricing', id, 'ADMIN_CREATE', { admin: admin.email, data: pricingData });
    return { success: true, pricingId: id, message: 'Quantity pricing added successfully' };
  } catch (error) {
    console.error('Error adding quantity pricing:', error);
    throw error;
  }
}

// ============================================
// PRESCRIPTION MANAGEMENT - COMPLETE WORKFLOW
// ============================================

function createPrescription(rxData) {
  try {
    if (!rxData?.patientId) { throw new Error('Patient ID required.'); }
    
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const user = getCurrentUser(); 
    const id = generateId('RX'); 
    const ts = new Date();
    
    sheet.appendRow([ 
      id, 
      user.affiliate.id, 
      rxData.patientId, 
      ts, 
      rxData.shipTo || 'Patient', 
      rxData.billingType || 'Patient', 
      '', // signature
      '', // signature_type
      '', // digital_signature
      rxData.instructions || '', 
      rxData.notes || '', 
      0, // total
      'Draft', 
      '', // pdf_url
      '', // email_status
      'unpaid', // payment_status
      '', // stripe_payment_intent_id
      'pending' // fax_status
    ]);
    
    SpreadsheetApp.flush(); 
    
    logAction('Prescription', id, 'CREATE', { affId: user.affiliate.id, patId: rxData.patientId });
    return { success: true, rxId: id, message: 'Draft created.' };
    
  } catch (error) { 
    console.error('Error createPrescription:', error); 
    logAction('Prescription', 'NEW', 'CREATE_FAILED', { err: error.message, data: rxData }); 
    throw new Error(`Create draft failed: ${error.message}`); 
  }
}

function addPrescriptionLine(lineData) {
  try {
    if (!lineData?.rxId || !lineData.drugId || !lineData.quantity || isNaN(lineData.quantity) || lineData.quantity < 1) {
      throw new Error('Invalid line data.');
    }
    
    const qty = parseInt(lineData.quantity);
    const rId = String(lineData.rxId).trim();
    const p = getPrescriptionData_(rId);
    const u = getCurrentUser();
    
    if (p.affiliateId !== u.affiliate.id) {
      throw new Error("Access Denied.");
    }

    const billType = lineData.billingType || p.billingType || 'Patient';
    
    // Get drug information
    let drugName = lineData.drugName;
    let unitPrice = 0;
    let priceSource = 'Standard';
    
    if (lineData.drugId.startsWith('CUSTOM_')) {
      // Custom drug - use provided price or default
      drugName = lineData.drugName;
      unitPrice = parseFloat(lineData.unitPrice) || DEFAULT_UNIT_PRICE;
      priceSource = 'Custom';
    } else {
      // Standard drug - calculate price based on user's tier
      const drug = getDrugById_(lineData.drugId);
      if (!drug) {
        throw new Error('Drug not found');
      }
      
      drugName = `${drug.name} ${drug.description}`.trim();
      
      // Get user's pricing tier and calculate price
      const userTier = u.user?.pricingTier || 'Tier 1';
      
      // First try quantity-based pricing
      const quantityPrice = getQuantityBasedPrice(lineData.drugId, userTier, qty);
      if (quantityPrice !== null) {
        unitPrice = quantityPrice;
        priceSource = `Quantity Tier (${userTier})`;
      } else {
        // Fall back to standard tier pricing
        if (userTier === 'Premier') {
          unitPrice = drug.premierPrice || drug.tier1Price || DEFAULT_UNIT_PRICE;
        } else {
          unitPrice = drug.tier1Price || DEFAULT_UNIT_PRICE;
        }
        priceSource = `Standard (${userTier})`;
      }
    }
    
    const lTotal = unitPrice * qty;
    const lId = generateId('LINE');
    
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTION_LINES);
    sheet.appendRow([
      lId, 
      rId, 
      lineData.drugId, 
      drugName,
      qty, 
      unitPrice, 
      lTotal, 
      priceSource,
      lineData.instructions || '', // instructions
      lineData.comments || '' // comments
    ]);
    
    SpreadsheetApp.flush();
    updatePrescriptionTotal_(rId);
    
    logAction('PrescriptionLine', lId, 'CREATE', {
      rxId: rId,
      drugId: lineData.drugId,
      drugName: drugName,
      qty: qty,
      price: unitPrice,
      total: lTotal,
      instructions: lineData.instructions,
      comments: lineData.comments,
      priceSource: priceSource
    });
    
    return {
      success: true,
      lineId: lId,
      unitPrice: unitPrice,
      lineTotal: lTotal,
      drugName: drugName,
      priceSource: priceSource
    };
    
  } catch (error) {
    console.error('Error addLine:', error);
    logAction('PrescriptionLine', lineData?.rxId || '?', 'CREATE_FAILED', {
      err: error.message,
      data: lineData
    });
    throw new Error(`Add med failed: ${error.message}`);
  }
}

function signAndFinalizePrescription(rxId, signatureData) {
  try {
    if (!rxId) { 
      throw new Error('Prescription ID required.'); 
    }
    
    const user = getCurrentUser(); 
    const p = getPrescriptionData_(rxId); 
    if (p.affiliateId !== user.affiliate.id) { 
      throw new Error("Access Denied."); 
    }
    
    const lines = getPrescriptionLines(rxId); 
    if (lines.length === 0) { 
      throw new Error('No medications added.'); 
    }

    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const data = sheet.getDataRange().getValues(); 
    let rowIndex = -1;
    for (let i = 1; i < data.length; i++) { 
      if (data[i]?.[COLUMN_MAP.PRESCRIPTIONS.RX_ID] == rxId) { 
        rowIndex = i + 1; 
        break; 
      } 
    }
    if (rowIndex === -1) { 
      throw new Error(`RX ${rxId} not found.`); 
    }

    // Update signature and status
    if (signatureData.signatureType === 'digital') {
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.SIGNATURE_TYPE + 1).setValue('digital');
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.DIGITAL_SIGNATURE + 1).setValue(signatureData.digitalSignature);
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.SIGNATURE + 1).setValue(''); // Clear manual signature
    } else {
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.SIGNATURE_TYPE + 1).setValue('manual');
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.SIGNATURE + 1).setValue(signatureData.signature);
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.DIGITAL_SIGNATURE + 1).setValue(''); // Clear digital signature
    }
    
    // Update final notes if provided
    if (signatureData.finalNotes) {
      const currentNotes = data[rowIndex - 1][COLUMN_MAP.PRESCRIPTIONS.NOTES] || '';
      const updatedNotes = currentNotes + (currentNotes ? '\n\n' : '') + 'Final Notes: ' + signatureData.finalNotes;
      sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.NOTES + 1).setValue(updatedNotes);
    }
    
    sheet.getRange(rowIndex, COLUMN_MAP.PRESCRIPTIONS.STATUS + 1).setValue('Completed');
    SpreadsheetApp.flush(); 
    
    // Generate PDF
    const pdfResult = generatePDFWithLogo(rxId);

    // Send fax if configured
    let faxResult = { success: false, message: 'Fax not configured' };
    const faxEmail = getConfig('FAX_EMAIL');
    if (faxEmail && pdfResult.success) {
      faxResult = sendPrescriptionFax(rxId, pdfResult.pdfUrl);
    }

    logAction('Prescription', rxId, 'SIGNED', { 
      lines: lines.length,
      signatureType: signatureData.signatureType,
      pdfGenerated: pdfResult.success,
      faxSent: faxResult.success
    });

    return { 
      success: true, 
      message: 'Prescription signed and completed.' + 
               (pdfResult.success ? ' PDF generated.' : ' PDF generation failed.') +
               (faxResult.success ? ' Fax sent.' : ' Fax not sent.'),
      pdfUrl: pdfResult.pdfUrl,
      faxStatus: faxResult
    };
  } catch (error) { 
    console.error(`Error sign (${rxId}):`, error); 
    logAction('Prescription', rxId, 'SIGN_ERROR', { err: error.message }); 
    throw new Error(`Sign failed: ${error.message}`); 
  }
}

function getPrescriptions(affiliateId, startDate = null, endDate = null) {
  let user; 
  try { 
    user = getCurrentUser(); 
    if (user.affiliate.id !== affiliateId) throw new Error("Affiliate mismatch."); 
  } catch (e) { 
    logAction('Prescription', affiliateId, 'GET_DENIED', { reqBy: getCurrentUserEmail_(), err: e.message }); 
    throw new Error("Access Denied."); 
  }
  
  try {
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const data = sheet.getDataRange().getValues(); 
    const prescriptions = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i]; 
      if (!row || row.length <= COLUMN_MAP.PRESCRIPTIONS.EMAIL_STATUS || 
          (row[COLUMN_MAP.PRESCRIPTIONS.AFFILIATE_ID] ? row[COLUMN_MAP.PRESCRIPTIONS.AFFILIATE_ID].toString().trim() : '') !== affiliateId) continue;
      
      const currentStatus = row[COLUMN_MAP.PRESCRIPTIONS.STATUS] || 'Unknown';
      
      // Filter by date range if provided
      if (startDate && endDate) {
        const rxDate = new Date(row[COLUMN_MAP.PRESCRIPTIONS.DATE_TIME]);
        const start = new Date(startDate);
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999); // End of day
        
        if (rxDate < start || rxDate > end) {
          continue;
        }
      }
      
      // Only return completed prescriptions (removed pending/canceled as per meeting)
      if (currentStatus !== 'Completed') {
        continue;
      }
      
      let dtFmt = row[COLUMN_MAP.PRESCRIPTIONS.DATE_TIME]; 
      if (dtFmt instanceof Date) dtFmt = dtFmt.toISOString();
      
      prescriptions.push({ 
        rxId: row[COLUMN_MAP.PRESCRIPTIONS.RX_ID] || '',
        affiliateId: row[COLUMN_MAP.PRESCRIPTIONS.AFFILIATE_ID] || '',
        patientId: row[COLUMN_MAP.PRESCRIPTIONS.PATIENT_ID] || '',
        patientName: getPatientName_(row[COLUMN_MAP.PRESCRIPTIONS.PATIENT_ID]),
        dateTime: dtFmt || '',
        shipTo: row[COLUMN_MAP.PRESCRIPTIONS.SHIP_TO] || '',
        billingType: row[COLUMN_MAP.PRESCRIPTIONS.BILLING_TYPE] || '',
        signatureType: row[COLUMN_MAP.PRESCRIPTIONS.SIGNATURE_TYPE] || '',
        digitalSignature: row[COLUMN_MAP.PRESCRIPTIONS.DIGITAL_SIGNATURE] || '',
        instructions: row[COLUMN_MAP.PRESCRIPTIONS.INSTRUCTIONS] || '',
        notes: row[COLUMN_MAP.PRESCRIPTIONS.NOTES] || '',
        total: parseFloat(row[COLUMN_MAP.PRESCRIPTIONS.TOTAL]) || 0,
        status: currentStatus,
        pdfUrl: row[COLUMN_MAP.PRESCRIPTIONS.PDF_URL] || '',
        emailStatus: row[COLUMN_MAP.PRESCRIPTIONS.EMAIL_STATUS] || '',
        paymentStatus: row[COLUMN_MAP.PRESCRIPTIONS.PAYMENT_STATUS] || '',
        stripePaymentIntentId: row[COLUMN_MAP.PRESCRIPTIONS.STRIPE_PAYMENT_INTENT_ID] || '',
        faxStatus: row[COLUMN_MAP.PRESCRIPTIONS.FAX_STATUS] || ''
      });
    }
    
    return prescriptions.sort((a,b) => { 
      try { return new Date(b.dateTime) - new Date(a.dateTime); } catch(e){ return 0; } 
    });
  } catch (error) { 
    console.error(`Error getPrescriptions (${affiliateId}):`, error); 
    logAction('Prescription', affiliateId, 'GET_ERROR', { err: error.message }); 
    return []; 
  }
}

// ============================================
// PAYMENT MANAGEMENT - YANGI FUNKSIYALAR
// ============================================

function getPayments(affiliateId) {
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PAYMENTS);
    const data = sheet.getDataRange().getValues();
    const payments = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length <= COLUMN_MAP.PAYMENTS.AFFILIATE_ID) continue;
      
      if (row[COLUMN_MAP.PAYMENTS.AFFILIATE_ID] === affiliateId) {
        payments.push({
          paymentId: row[COLUMN_MAP.PAYMENTS.PAYMENT_ID],
          rxId: row[COLUMN_MAP.PAYMENTS.RX_ID],
          amount: parseFloat(row[COLUMN_MAP.PAYMENTS.AMOUNT]) || 0,
          currency: row[COLUMN_MAP.PAYMENTS.CURRENCY] || 'USD',
          status: row[COLUMN_MAP.PAYMENTS.STATUS] || 'pending',
          createdAt: row[COLUMN_MAP.PAYMENTS.CREATED_AT],
          customerEmail: row[COLUMN_MAP.PAYMENTS.CUSTOMER_EMAIL] || ''
        });
      }
    }
    
    return payments;
  } catch (error) {
    console.error('Error getting payments:', error);
    return [];
  }
}

function createPayment(paymentData) {
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PAYMENTS);
    const user = getCurrentUser();
    const id = generateId('PAY_');
    const ts = new Date();
    
    sheet.appendRow([
      id,
      paymentData.rxId,
      paymentData.amount,
      paymentData.currency || 'USD',
      paymentData.status || 'pending',
      ts,
      ts,
      paymentData.stripePaymentIntentId || '',
      paymentData.stripeClientSecret || '',
      paymentData.customerEmail || '',
      user.affiliate.id
    ]);
    
    SpreadsheetApp.flush();
    
    logAction('Payment', id, 'CREATE', { 
      rxId: paymentData.rxId, 
      amount: paymentData.amount,
      status: paymentData.status 
    });
    
    return { success: true, paymentId: id, message: 'Payment record created' };
  } catch (error) {
    console.error('Error creating payment:', error);
    throw error;
  }
}

// ============================================
// FAX INTEGRATION
// ============================================

function sendPrescriptionFax(rxId, pdfUrl) {
  try {
    const faxEmail = getConfig('FAX_EMAIL');
    if (!faxEmail) {
      return { success: false, message: 'Fax email not configured' };
    }
    
    // Get prescription data
    const prescription = getPrescriptionData_(rxId);
    const patient = getPatientData_(prescription.patientId);
    const user = getCurrentUser();
    
    // Download PDF - extract file ID from URL
    let fileId = null;
    if (pdfUrl.includes('/d/')) {
      fileId = pdfUrl.split('/d/')[1].split('/')[0];
    } else if (pdfUrl.includes('id=')) {
      fileId = pdfUrl.split('id=')[1].split('&')[0];
    } else {
      // Assume the URL is already a file ID
      fileId = pdfUrl;
    }
    
    if (!fileId) {
      throw new Error('Invalid PDF URL format');
    }
    
    const pdfFile = DriveApp.getFileById(fileId);
    const pdfBlob = pdfFile.getBlob();
    
    // Prepare fax email
    const subject = `Prescription Fax - RX ${rxId} - ${patient.fullName}`;
    const body = `
Prescription Fax Transmission

Prescription ID: ${rxId}
Patient: ${patient.fullName}
Date: ${new Date().toLocaleString()}
Prescriber: ${user.affiliate.name}

This is an automated fax transmission from the PEHR Prescription System.
    `.trim();
    
    // Send fax email
    MailApp.sendEmail({
      to: faxEmail,
      subject: subject,
      body: body,
      attachments: [pdfBlob]
    });
    
    // Update fax status
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS);
    const data = sheet.getDataRange().getValues();
    
    for (let i = 1; i < data.length; i++) {
      if (data[i] && data[i][COLUMN_MAP.PRESCRIPTIONS.RX_ID] === rxId) {
        sheet.getRange(i + 1, COLUMN_MAP.PRESCRIPTIONS.FAX_STATUS + 1).setValue('sent');
        break;
      }
    }
    
    SpreadsheetApp.flush();
    
    logAction('Fax', rxId, 'FAX_SENT', {
      rxId: rxId,
      faxEmail: faxEmail,
      patient: patient.fullName
    });
    
    return { success: true, message: 'Fax sent successfully' };
  } catch (error) {
    console.error('Error sending fax:', error);
    logAction('Fax', rxId, 'FAX_ERROR', { error: error.message });
    return { success: false, message: 'Fax sending failed: ' + error.message };
  }
}

// ============================================
// DATA IMPORT/EXPORT - COMPLETE FUNCTIONALITY
// ============================================

function exportPatients(affiliateId = null) {
  const admin = _ensureAdmin();
  try {
    let patients;
    if (affiliateId) {
      patients = getPatients(affiliateId);
    } else {
      // Export all patients for admin
      const ss = getSpreadsheet_();
      const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS);
      const data = sheet.getDataRange().getValues();
      patients = [];
      
      for (let i = 1; i < data.length; i++) {
        const row = data[i];
        if (row && row.length > COLUMN_MAP.PATIENTS.CREATED_BY) {
          patients.push({
            id: row[COLUMN_MAP.PATIENTS.ID],
            affiliateId: row[COLUMN_MAP.PATIENTS.AFFILIATE_ID],
            fullName: row[COLUMN_MAP.PATIENTS.FULL_NAME],
            dob: row[COLUMN_MAP.PATIENTS.DOB],
            phone: row[COLUMN_MAP.PATIENTS.PHONE],
            street: row[COLUMN_MAP.PATIENTS.STREET],
            city: row[COLUMN_MAP.PATIENTS.CITY],
            state: row[COLUMN_MAP.PATIENTS.STATE],
            zip: row[COLUMN_MAP.PATIENTS.ZIP],
            notes: row[COLUMN_MAP.PATIENTS.NOTES],
            location: row[COLUMN_MAP.PATIENTS.LOCATION] || ''
          });
        }
      }
    }
    
    return patients;
  } catch (error) {
    console.error('Error exporting patients:', error);
    throw error;
  }
}

function exportDrugs() {
  const admin = _ensureAdmin();
  try {
    return getDrugs();
  } catch (error) {
    console.error('Error exporting drugs:', error);
    throw error;
  }
}

function importPatients(patientsData) {
  const admin = _ensureAdmin();
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS);
    const ts = new Date();
    
    let importedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;
    
    for (const patientData of patientsData) {
      try {
        if (!patientData.fullName || !patientData.dob) {
          errorCount++;
          continue; // Skip invalid records
        }
        
        // Assign location if not provided
        if (!patientData.location) {
          patientData.location = 'Default';
        }
        
        // Check if patient already exists
        const existingPatients = getPatients(patientData.affiliateId);
        const existingPatient = existingPatients.find(p => 
          p.fullName === patientData.fullName && p.dob === patientData.dob
        );
        
        if (existingPatient) {
          // Update existing patient
          updatePatient(existingPatient.id, patientData);
          updatedCount++;
        } else {
          // Create new patient
          sheet.appendRow([
            generateId('PAT'),
            patientData.affiliateId,
            patientData.fullName,
            patientData.dob,
            patientData.phone || '',
            patientData.street || '',
            patientData.city || '',
            patientData.state || '',
            patientData.zip || '',
            patientData.notes || '',
            ts,
            admin.email,
            patientData.location
          ]);
          importedCount++;
        }
      } catch (rowError) {
        console.error('Error processing patient row:', rowError);
        errorCount++;
      }
    }
    
    SpreadsheetApp.flush();
    clearAllCaches();
    
    logAction('Patients', 'IMPORT', 'ADMIN_IMPORT', {
      admin: admin.email,
      imported: importedCount,
      updated: updatedCount,
      errors: errorCount,
      total: patientsData.length
    });
    
    return {
      success: true,
      imported: importedCount,
      updated: updatedCount,
      errors: errorCount,
      total: patientsData.length
    };
  } catch (error) {
    console.error('Error importing patients:', error);
    throw error;
  }
}

function importDrugs(drugsData) {
  const admin = _ensureAdmin();
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.DRUGS);
    const ts = new Date();
    
    let importedCount = 0;
    let updatedCount = 0;
    let errorCount = 0;
    
    for (const drugData of drugsData) {
      try {
        if (!drugData.name) {
          errorCount++;
          continue; // Skip invalid records
        }
        
        // Check if drug already exists
        const existingDrugs = getDrugs();
        const existingDrug = existingDrugs.find(d => 
          d.name === drugData.name && d.description === drugData.description
        );
        
        if (existingDrug) {
          // Update existing drug
          updateDrug(existingDrug.id, drugData);
          updatedCount++;
        } else {
          // Create new drug
          sheet.appendRow([
            generateId('DRG'),
            drugData.name,
            drugData.description || '',
            drugData.categoryId || '',
            true,
            admin.email,
            false, // Not custom
            parseFloat(drugData.tier1Price) || 0,
            parseFloat(drugData.premierPrice) || 0,
            'approved'
          ]);
          importedCount++;
        }
      } catch (rowError) {
        console.error('Error processing drug row:', rowError);
        errorCount++;
      }
    }
    
    SpreadsheetApp.flush();
    clearAllCaches();
    
    logAction('Drugs', 'IMPORT', 'ADMIN_IMPORT', {
      admin: admin.email,
      imported: importedCount,
      updated: updatedCount,
      errors: errorCount,
      total: drugsData.length
    });
    
    return {
      success: true,
      imported: importedCount,
      updated: updatedCount,
      errors: errorCount,
      total: drugsData.length
    };
  } catch (error) {
    console.error('Error importing drugs:', error);
    throw error;
  }
}

// ============================================
// CSV PROCESSING FUNCTIONS
// ============================================

function processCSVFile(csvBlob) {
  try {
    const csvContent = csvBlob.getDataAsString();
    const lines = csvContent.split('\n').filter(line => line.trim());
    
    if (lines.length < 2) {
      throw new Error('CSV file is empty or has no data rows');
    }
    
    const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
    const data = [];
    
    for (let i = 1; i < lines.length; i++) {
      const values = parseCSVLine(lines[i]);
      if (values.length === headers.length) {
        const row = {};
        headers.forEach((header, index) => {
          row[header] = values[index] || '';
        });
        data.push(row);
      }
    }
    
    return data;
  } catch (error) {
    console.error('Error processing CSV file:', error);
    throw error;
  }
}

function parseCSVLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === ',' && !inQuotes) {
      values.push(current.trim().replace(/^"|"$/g, ''));
      current = '';
    } else {
      current += char;
    }
  }
  
  values.push(current.trim().replace(/^"|"$/g, ''));
  return values;
}

// ============================================
// PDF GENERATION - UPDATED FORMAT
// ============================================

function generatePDFWithLogo(rxId) {
  let pdfUrl = null; 
  const start = Date.now();
  try {
    const rx = getPrescriptionData_(rxId); 
    const lines = getPrescriptionLines(rxId);
    const user = getCurrentUser(); 
    const patient = getPatientData_(rx.patientId);
    const html = createPrescriptionHTML_WithLogo_(rx, lines, user.affiliate, patient);
    
    let pdfBlob = Utilities.newBlob(html, 'text/html', `rx_${rxId}.html`).getAs('application/pdf');
    if (pdfBlob) {
      pdfBlob.setName(`RX_${rxId}.pdf`);
    }

    const folderId = getConfig('PDF_FOLDER_ID'); 
    let targetFolder = DriveApp.getRootFolder();
    if (folderId) { 
      try { 
        targetFolder = DriveApp.getFolderById(folderId); 
      } catch (e) { 
        console.warn(`PDF folder invalid, using root. Err: ${e.message}`); 
      } 
    }
    
    // Folder structure
    const y = new Date().getFullYear().toString(); 
    const m = String(new Date().getMonth() + 1).padStart(2,'0'); 
    const af = user.affiliate.id || 'Unknown';
    const yf = getOrCreateFolder_(targetFolder, y); 
    const mf = getOrCreateFolder_(yf, m); 
    const aff = getOrCreateFolder_(mf, af);
    
    const pdfName = `RX_${rxId}.pdf`; 
    const existingFiles = aff.getFilesByName(pdfName);
    let file = existingFiles.hasNext() ? existingFiles.next() : null;
    
    if (file) { 
      file.setContent(pdfBlob); 
    } else { 
      file = aff.createFile(pdfBlob); 
    }
    pdfUrl = file.getUrl();

    // Update spreadsheet
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const data = sheet.getDataRange().getValues(); 
    for (let i = 1; i < data.length; i++) { 
      if (data[i] && data[i][COLUMN_MAP.PRESCRIPTIONS.RX_ID] === rxId) { 
        sheet.getRange(i + 1, COLUMN_MAP.PRESCRIPTIONS.PDF_URL + 1).setValue(pdfUrl); 
        break; 
      } 
    }
    
    SpreadsheetApp.flush();
    
    const dur = Date.now() - start; 
    logAction('Prescription', rxId, 'PDF_LOGO_OK', { url: pdfUrl, ms: dur }); 
    return { success: true, pdfUrl: pdfUrl };
  } catch (error) { 
    const dur = Date.now() - start; 
    console.error(`Error generatePDFWithLogo (${rxId}) after ${dur}ms:`, error); 
    logAction('Prescription', rxId, 'PDF_LOGO_ERROR', { err: error.message, ms: dur }); 
    return { success: false, pdfUrl: null, error: error.message }; 
  }
}

function createPrescriptionHTML_WithLogo_(rx, lines, affiliate, patient) {
  const companyName = getConfig('COMPANY_NAME') || 'PEHR Pharmacy';
  
  // Format dates
  const dtFmt = rx.dateTime ? formatDateForDisplay_(rx.dateTime) : 'N/A';
  const dobFmt = patient.dob ? formatDateForDisplay_(patient.dob) : 'N/A';

  // Format address
  const patientAddress = `${patient.street}, ${patient.city}, ${patient.state} ${patient.zip}`.replace(/, ,/g, ',').replace(/\s+/g, ' ').trim();
  const affiliateAddress = affiliate.address || '';
  const affiliatePhone = affiliate.phone || '';

  // Signature display with script font for digital signatures
  let signatureHTML = '';
  if (rx.signatureType === 'digital') {
    const signatureDate = new Date();
    const formattedDate = signatureDate.toLocaleString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    signatureHTML = `
      <div style="font-family: 'Brush Script MT', 'Lucida Handwriting', cursive; font-size: 28px; margin: 20px 0; border: 1px solid #ccc; padding: 20px; border-radius: 5px; text-align: center;">
        ${escapeHtml_(rx.digitalSignature)}
      </div>
      <div style="margin-top: 10px; font-size: 12px; color: #666; text-align: center;">
        Date and Time: ${formattedDate}
      </div>
    `;
  } else if (rx.signature) {
    signatureHTML = `
      <div style="margin: 20px 0;">
        <img src="${rx.signature}" alt="Signature" style="max-width: 200px; max-height: 80px; border: 1px solid #ccc;">
      </div>
      <div style="margin-top: 10px; font-size: 12px; color: #666;">
        Manually signed on: ${new Date().toLocaleString()}
      </div>
    `;
  }

  // Medications table - NO PRICING as per meeting requirement
  const linesHTML = lines.map(line => `
    <tr>
      <td style="border:1px solid #ccc;padding:8px;">${escapeHtml_(line.drugName)}</td>
      <td style="border:1px solid #ccc;padding:8px;text-align:center;">${line.quantity}</td>
      <td style="border:1px solid #ccc;padding:8px;">${escapeHtml_(line.instructions || '')}</td>
      <td style="border:1px solid #ccc;padding:8px;">${escapeHtml_(line.comments || '')}</td>
    </tr>
  `).join('');

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>RX ${escapeHtml_(rx.rxId)}</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; color: #333; line-height: 1.4; }
    .header { text-align: center; margin-bottom: 30px; border-bottom: 2px solid #2563eb; padding-bottom: 20px; }
    .section { margin-bottom: 25px; }
    .section-title { background: #f5f5f5; padding: 8px 12px; font-weight: bold; border-left: 4px solid #2563eb; margin-bottom: 15px; }
    .info-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin: 15px 0; }
    .meds-table { width: 100%; border-collapse: collapse; margin: 15px 0; font-size: 12px; }
    .meds-table th { background: #34495e; color: white; padding: 10px; text-align: left; font-weight: bold; }
    .meds-table td { border: 1px solid #ddd; padding: 8px; }
    .signature-box { border: 2px solid #ccc; padding: 20px; margin: 20px 0; text-align: center; min-height: 120px; }
    .footer { margin-top: 40px; text-align: center; font-size: 12px; color: #666; border-top: 1px solid #ccc; padding-top: 10px; }
    @media print { body { margin: 0; } .header { border-bottom: 2px solid #000; } }
  </style>
</head>
<body>
  <div class="header">
    <h1>${escapeHtml_(companyName)}</h1>
    <h2>PRESCRIPTION ORDER</h2>
  </div>

  <div class="section">
    <div class="section-title">PRESCRIBER INFORMATION</div>
    <div class="info-grid">
      <div>
        <strong>Name:</strong> ${escapeHtml_(affiliate.name)}<br>
        <strong>Phone:</strong> ${escapeHtml_(affiliatePhone)}
      </div>
      <div>
        <strong>Prescription ID:</strong> ${escapeHtml_(rx.rxId)}<br>
        <strong>Date:</strong> ${escapeHtml_(dtFmt)}<br>
        <strong>Status:</strong> ${escapeHtml_(rx.status)}
      </div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">PATIENT INFORMATION</div>
    <div class="info-grid">
      <div>
        <strong>Name:</strong> ${escapeHtml_(patient.fullName)}<br>
        <strong>DOB:</strong> ${escapeHtml_(dobFmt)}<br>
        <strong>Phone:</strong> ${escapeHtml_(patient.phone)}
      </div>
      <div>
        <strong>Address:</strong> ${escapeHtml_(patientAddress)}
      </div>
    </div>
  </div>

  <div class="section">
    <div class="section-title">MEDICATIONS PRESCRIBED</div>
    <table class="meds-table">
      <thead>
        <tr>
          <th>Drug Name / Strength / Dosage Form</th>
          <th>Quantity</th>
          <th>Instructions</th>
          <th>Comments</th>
        </tr>
      </thead>
      <tbody>${linesHTML}</tbody>
    </table>
  </div>

  ${rx.instructions ? `
  <div class="section">
    <div class="section-title">PATIENT INSTRUCTIONS</div>
    <div style="padding: 15px; background: #f8f9fa; border-radius: 4px; border-left: 4px solid #28a745;">
      ${escapeHtml_(rx.instructions)}
    </div>
  </div>
  ` : ''}

  ${rx.notes ? `
  <div class="section">
    <div class="section-title">PRESCRIBER NOTES</div>
    <div style="padding: 15px; background: #fff3cd; border-radius: 4px; border-left: 4px solid #ffc107;">
      ${escapeHtml_(rx.notes)}
    </div>
  </div>
  ` : ''}

  <div class="section">
    <div class="section-title">AUTHORIZATION</div>
    <div class="signature-box">
      ${signatureHTML}
    </div>
  </div>

  <div class="footer">
    ${escapeHtml_(companyName)} | PEHR Prescription System v7.0 | ${new Date().getFullYear()}
  </div>
</body>
</html>`;
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function getCurrentUserEmail_() {
  try { 
    return Session.getActiveUser().getEmail(); 
  } catch (e) { 
    console.error("Error getting user email:", e); 
    return null; 
  }
}

function getCurrentUser() {
  try {
    const email = getCurrentUserEmail_();
    if (!email) throw new Error("No user email.");
    
    const affiliate = getUserAffiliate(email);
    if (!affiliate) throw new Error('User not authorized or inactive.');
    
    const user = getUserDatabase(email);
    
    // Admin check
    const adminEmails = getConfig('ADMIN_EMAILS') ? 
      getConfig('ADMIN_EMAILS').split(',') : ['developer@pehrusa.com'];
    
    const isAdmin = adminEmails.includes(email.toLowerCase()) || 
                   (user && user.role === 'Admin');
    
    return {
      email: email,
      affiliate: affiliate,
      user: user,
      databaseId: user ? user.databaseId : 'included_database',
      isAdmin: isAdmin,
      pricingTier: user ? user.pricingTier : 'Tier 1'
    };
  } catch (error) {
    console.error('Error getCurrentUser:', error);
    throw error;
  }
}

function getUserAffiliate(email) {
  if (!email) return null;
  
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.AFFILIATES);
    const data = sheet.getDataRange().getValues();
    const searchEmailLower = email.toString().trim().toLowerCase();

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length <= COLUMN_MAP.AFFILIATES.EMAIL) continue;
      
      const rowEmail = row[COLUMN_MAP.AFFILIATES.EMAIL]?.toString().trim().toLowerCase();
      const isActive = row[COLUMN_MAP.AFFILIATES.IS_ACTIVE] === true || 
                      String(row[COLUMN_MAP.AFFILIATES.IS_ACTIVE]).toUpperCase() === 'TRUE';

      if (rowEmail === searchEmailLower && isActive) {
        return { 
          id: row[COLUMN_MAP.AFFILIATES.ID] || generateId('AFF_'),
          name: row[COLUMN_MAP.AFFILIATES.NAME] || 'N/A', 
          email: row[COLUMN_MAP.AFFILIATES.EMAIL],
          logo: row[COLUMN_MAP.AFFILIATES.LOGO] || '',
          color: row[COLUMN_MAP.AFFILIATES.COLOR] || '#2563eb',
          address: row[COLUMN_MAP.AFFILIATES.ADDRESS] || '',
          phone: row[COLUMN_MAP.AFFILIATES.PHONE] || '',
          license: row[COLUMN_MAP.AFFILIATES.LICENSE] || ''
        };
      }
    }
    
    return null;
  } catch (error) { 
    console.error(`Error getting affiliate for "${email}":`, error); 
    return null; 
  }
}

function getUserDatabase(userEmail) {
  if (!userEmail) return null;

  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.USERS);
    const data = sheet.getDataRange().getValues();
    const searchEmailLower = userEmail.toString().trim().toLowerCase();

    for (let i = 1; i < data.length; i++) {
      const row = data[i];
      if (!row || row.length <= COLUMN_MAP.USERS.EMAIL) continue;
      
      const rowEmail = row[COLUMN_MAP.USERS.EMAIL]?.toString().trim().toLowerCase();
      const isActive = row[COLUMN_MAP.USERS.STATUS] === true || 
                      String(row[COLUMN_MAP.USERS.STATUS]).toUpperCase() === 'TRUE' ||
                      String(row[COLUMN_MAP.USERS.STATUS]).toUpperCase() === 'ACTIVE';

      if (rowEmail === searchEmailLower && isActive) {
        return {
          id: row[COLUMN_MAP.USERS.ID] || generateId('USER_'),
          name: row[COLUMN_MAP.USERS.NAME] || 'N/A', 
          email: row[COLUMN_MAP.USERS.EMAIL],
          role: row[COLUMN_MAP.USERS.ROLE] || 'User',
          databaseId: row[COLUMN_MAP.USERS.DATABASE_ID] || 'included_database',
          pricingTier: row[COLUMN_MAP.USERS.PRICING_TIER] || 'Tier 1',
          location: row[COLUMN_MAP.USERS.LOCATION] || 'Default'
        };
      }
    }
    
    return null;
  } catch (error) {
    console.error(`Error getting user database for "${userEmail}":`, error);
    return null;
  }
}

function generateId(prefix) {
  return prefix + Date.now() + Math.random().toString(36).substring(2, 7).toUpperCase();
}

function logAction(entity, entityId, action, payload = {}) {
  try {
    const ss = getSpreadsheet_();
    const sheet = getSheet_(ss, SHEET_NAMES.SYSTEM_LOG);
    const timestamp = new Date();
    const actor = getCurrentUserEmail_() || 'SYSTEM';
    
    let payloadString = '[Payload Err]'; 
    try { payloadString = JSON.stringify(payload); } catch (e) {}
    if (payloadString.length > 45000) { 
      payloadString = payloadString.substring(0, 45000) + "...[TRUNCATED]"; 
    }
    
    sheet.appendRow([
      generateId('LOG'), 
      entity, 
      entityId, 
      action, 
      actor, 
      timestamp, 
      payloadString
    ]);
    
  } catch (error) { 
    console.error('CRITICAL: Error logging:', { entity, entityId, action, error: error.message }); 
  }
}

function clearAllCaches() {
  try {
    scriptCache.remove('all_drugs_v4');
    // Clear other caches as needed
    return { success: true, message: 'Caches cleared' };
  } catch (error) {
    console.error('Error clearing caches:', error);
    return { success: false, error: error.message };
  }
}

function _ensureAdmin() { 
  const u = getCurrentUser(); 
  if (!u.isAdmin) { 
    throw new Error('Admin access required.'); 
  } 
  return u; 
}

function escapeHtml_(text) {
  if (text == null) return '';
  return text.toString()
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function formatDateForDisplay_(dateString) {
  if (!dateString) return 'N/A';
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('en-US', {
      year: 'numeric', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return 'N/A';
  }
}

function getOrCreateFolder_(parentFolder, folderName) {
  try {
    const folders = parentFolder.getFoldersByName(folderName);
    if (folders.hasNext()) {
      return folders.next();
    }
    return parentFolder.createFolder(folderName);
  } catch (error) {
    console.error(`Error creating folder ${folderName}:`, error);
    throw error;
  }
}

// ============================================
// INTERNAL HELPER FUNCTIONS
// ============================================

function getDrugById_(drugId) {
  try {
    const drugs = getDrugs();
    return drugs.find(drug => drug.id === drugId);
  } catch (error) {
    console.error(`Error getting drug by ID ${drugId}:`, error);
    return null;
  }
}

function getPatientName_(patientId) {
  try { 
    if (!patientId) return 'Unknown'; 
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS); 
    const data = sheet.getDataRange().getValues(); 
    for (let i = 1; i < data.length; i++) { 
      if (data[i]?.[COLUMN_MAP.PATIENTS.ID] == patientId) 
        return data[i][COLUMN_MAP.PATIENTS.FULL_NAME] || 'Unnamed'; 
    } 
    return `Patient [${patientId}]`; 
  } catch (error) { 
    console.error(`Error getPatName ${patientId}:`, error); 
    return `Error [${patientId}]`; 
  }
}

function getPatientData_(patientId) {
  try { 
    if (!patientId) throw new Error("ID missing"); 
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PATIENTS); 
    const data = sheet.getDataRange().getValues(); 
    for (let i = 1; i < data.length; i++) { 
      const r = data[i]; 
      if (r && r.length > COLUMN_MAP.PATIENTS.CREATED_BY && String(r[COLUMN_MAP.PATIENTS.ID]) === String(patientId)) { 
        let dFmt = r[COLUMN_MAP.PATIENTS.DOB]; 
        if (dFmt instanceof Date) {
          dFmt = Utilities.formatDate(dFmt, Session.getScriptTimeZone(), 'yyyy-MM-dd');
        } else if (dFmt) {
          try { 
            dFmt = Utilities.formatDate(new Date(dFmt), Session.getScriptTimeZone(), 'yyyy-MM-dd'); 
          } catch(e){} 
        }
        return { 
          id: r[COLUMN_MAP.PATIENTS.ID], 
          affiliateId: r[COLUMN_MAP.PATIENTS.AFFILIATE_ID], 
          fullName: r[COLUMN_MAP.PATIENTS.FULL_NAME] || 'N/A', 
          dob: dFmt || '', 
          phone: r[COLUMN_MAP.PATIENTS.PHONE] || '', 
          street: r[COLUMN_MAP.PATIENTS.STREET] || '', 
          city: r[COLUMN_MAP.PATIENTS.CITY] || '', 
          state: r[COLUMN_MAP.PATIENTS.STATE] || '', 
          zip: r[COLUMN_MAP.PATIENTS.ZIP] || '', 
          notes: r[COLUMN_MAP.PATIENTS.NOTES] || '' 
        }; 
      } 
    } 
    throw new Error(`Patient ${patientId} not found.`); 
  } catch (error) { 
    console.error(`Error getPatData ${patientId}:`, error); 
    throw error; 
  }
}

function getPrescriptionData_(rxId) {
  try { 
    if (!rxId) throw new Error("RX ID missing"); 
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const data = sheet.getDataRange().getValues(); 
    
    for (let i = 1; i < data.length; i++) { 
      const r = data[i]; 
      if (!r || r.length === 0) continue;
      
      if (r[COLUMN_MAP.PRESCRIPTIONS.RX_ID] == rxId) { 
        let dtFmt = r[COLUMN_MAP.PRESCRIPTIONS.DATE_TIME]; 
        if (dtFmt instanceof Date) dtFmt = dtFmt.toISOString(); 
        
        return { 
          rxId: r[COLUMN_MAP.PRESCRIPTIONS.RX_ID],
          affiliateId: r[COLUMN_MAP.PRESCRIPTIONS.AFFILIATE_ID], 
          patientId: r[COLUMN_MAP.PRESCRIPTIONS.PATIENT_ID], 
          dateTime: dtFmt || '', 
          shipTo: r[COLUMN_MAP.PRESCRIPTIONS.SHIP_TO], 
          billingType: r[COLUMN_MAP.PRESCRIPTIONS.BILLING_TYPE], 
          signature: r[COLUMN_MAP.PRESCRIPTIONS.SIGNATURE], 
          signatureType: r[COLUMN_MAP.PRESCRIPTIONS.SIGNATURE_TYPE], 
          digitalSignature: r[COLUMN_MAP.PRESCRIPTIONS.DIGITAL_SIGNATURE], 
          instructions: r[COLUMN_MAP.PRESCRIPTIONS.INSTRUCTIONS], 
          notes: r[COLUMN_MAP.PRESCRIPTIONS.NOTES], 
          total: parseFloat(r[COLUMN_MAP.PRESCRIPTIONS.TOTAL]) || 0,
          status: r[COLUMN_MAP.PRESCRIPTIONS.STATUS], 
          pdfUrl: r[COLUMN_MAP.PRESCRIPTIONS.PDF_URL], 
          emailStatus: r[COLUMN_MAP.PRESCRIPTIONS.EMAIL_STATUS],
          paymentStatus: r[COLUMN_MAP.PRESCRIPTIONS.PAYMENT_STATUS] || 'unpaid',
          stripePaymentIntentId: r[COLUMN_MAP.PRESCRIPTIONS.STRIPE_PAYMENT_INTENT_ID] || '',
          faxStatus: r[COLUMN_MAP.PRESCRIPTIONS.FAX_STATUS] || ''
        };
      } 
    } 
    throw new Error(`RX ${rxId} not found in prescriptions sheet.`); 
  } catch (error) { 
    console.error(`Error getRxData ${rxId}:`, error); 
    throw error; 
  }
}

function getPrescriptionLines(rxId) {
  let pAffId; 
  try { 
    const p = getPrescriptionData_(rxId); 
    pAffId = p.affiliateId; 
    const u = getCurrentUser(); 
    if (u.affiliate.id !== pAffId) throw new Error("Affiliate mismatch."); 
  } catch(e){ 
    console.error("Security error getLines:", e); 
    return []; 
  }
  
  try {
    if (!rxId) return [];
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTION_LINES); 
    const data = sheet.getDataRange().getValues(); 
    const lines = [];
    
    for (let i = 1; i < data.length; i++) {
      const row = data[i]; 
      if (row && row.length > COLUMN_MAP.PRESCRIPTION_LINES.COMMENTS && 
          String(row[COLUMN_MAP.PRESCRIPTION_LINES.RX_ID]) === String(rxId)) {
        lines.push({ 
          lineId: row[COLUMN_MAP.PRESCRIPTION_LINES.LINE_ID] || '',
          rxId: row[COLUMN_MAP.PRESCRIPTION_LINES.RX_ID] || '',
          drugId: row[COLUMN_MAP.PRESCRIPTION_LINES.DRUG_ID] || '',
          drugName: row[COLUMN_MAP.PRESCRIPTION_LINES.DRUG_NAME] || '',
          quantity: parseFloat(row[COLUMN_MAP.PRESCRIPTION_LINES.QUANTITY]) || 0,
          unitPrice: parseFloat(row[COLUMN_MAP.PRESCRIPTION_LINES.UNIT_PRICE]) || 0,
          lineTotal: parseFloat(row[COLUMN_MAP.PRESCRIPTION_LINES.LINE_TOTAL]) || 0,
          instructions: row[COLUMN_MAP.PRESCRIPTION_LINES.INSTRUCTIONS] || '',
          comments: row[COLUMN_MAP.PRESCRIPTION_LINES.COMMENTS] || ''
        });
      }
    }
    
    return lines;
  } catch (error) { 
    console.error(`Error getLines (${rxId}):`, error); 
    return []; 
  }
}

function updatePrescriptionTotal_(rxId) {
  try { 
    const lines = getPrescriptionLines(rxId); 
    const total = lines.reduce((s, l) => s + (Number(l.lineTotal) || 0), 0); 
    const ss = getSpreadsheet_(); 
    const sheet = getSheet_(ss, SHEET_NAMES.PRESCRIPTIONS); 
    const data = sheet.getDataRange().getValues(); 
    for (let i = 1; i < data.length; i++) { 
      if (data[i]?.[COLUMN_MAP.PRESCRIPTIONS.RX_ID] === rxId) { 
        sheet.getRange(i + 1, COLUMN_MAP.PRESCRIPTIONS.TOTAL + 1).setValue(total.toFixed(2)); 
        break; 
      } 
    } 
    SpreadsheetApp.flush(); 
  } catch (error) { 
    console.error(`Error updateRxTotal ${rxId}:`, error); 
  }
}

// ============================================
// WEBAPP ENTRY POINT
// ============================================

function doGet(e) {
  try {
    const userEmail = getCurrentUserEmail_();
    const affiliate = getUserAffiliate(userEmail);
    
    if (!affiliate) {
      return HtmlService.createHtmlOutput('Unauthorized: Your email is not associated with an active clinic.').setTitle('Access Denied');
    }

    return HtmlService.createHtmlOutputFromFile('Index')
      .setTitle('PEHR Secure Prescription System v7.0')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);

  } catch (error) {
    console.error('FATAL doGet Error:', error);
    return HtmlService.createHtmlOutput(`
      <h1>Application Error</h1>
      <p>${error.message}</p>
      <p>Please contact system administrator.</p>
    `);
  }
}

function doPost(e) {
  try {
    // Handle file uploads for import
    if (e.parameter.importType) {
      return handleImportRequest(e);
    }
    
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: 'Invalid endpoint'
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (error) {
    console.error('Error in doPost:', error);
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

function handleImportRequest(e) {
  const admin = _ensureAdmin();
  try {
    const importType = e.parameter.importType;
    const fileBlob = e.postData.contents;
    
    if (!fileBlob) {
      throw new Error('No file uploaded');
    }
    
    const csvData = processCSVFile(Utilities.newBlob(fileBlob, 'text/csv'));
    
    if (importType === 'patients') {
      const result = importPatients(csvData);
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    } else if (importType === 'drugs') {
      const result = importDrugs(csvData);
      return ContentService.createTextOutput(JSON.stringify(result))
        .setMimeType(ContentService.MimeType.JSON);
    } else {
      throw new Error('Invalid import type');
    }
  } catch (error) {
    console.error('Error handling import request:', error);
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.message
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

// ============================================
// SYSTEM INITIALIZATION
// ============================================

function initializeSystem() {
  const admin = _ensureAdmin();
  try {
    // Create default categories if they don't exist
    const existingCategories = getDrugCategories();
    const defaultCategories = [
      { name: 'Dermatology', description: 'Skin and dermatological medications' },
      { name: 'Men\'s Health', description: 'Medications for men\'s health' },
      { name: 'Women\'s Health', description: 'Medications for women\'s health' },
      { name: 'Cardiology', description: 'Heart and cardiovascular medications' },
      { name: 'Endocrinology', description: 'Hormone and endocrine medications' }
    ];
    
    let createdCount = 0;
    for (const category of defaultCategories) {
      if (!existingCategories.find(c => c.name === category.name)) {
        createDrugCategory(category);
        createdCount++;
      }
    }
    
    return {
      success: true,
      message: `System initialized successfully. Created ${createdCount} default categories.`
    };
  } catch (error) {
    console.error('Error initializing system:', error);
    throw error;
  }
}

// ============================================
// TEST FUNCTION - BARCHA FUNKSIYALARNI TEKSHIRISH
// ============================================

function testAllFunctions() {
  try {
    console.log("=== PEHR SYSTEM TEST ===");
    
    // Test user authentication
    const user = getCurrentUser();
    console.log("User:", user.email);
    
    // Test data retrieval
    const patients = getPatients(user.affiliate.id);
    console.log("Patients:", patients.length);
    
    const drugs = getDrugs();
    console.log("Drugs:", drugs.length);
    
    const categories = getDrugCategories();
    console.log("Categories:", categories.length);
    
    const prescriptions = getPrescriptions(user.affiliate.id);
    console.log("Prescriptions:", prescriptions.length);
    
    const dashboardData = getDashboardData(user.affiliate.id);
    console.log("Dashboard Data:", dashboardData);
    
    const payments = getPayments(user.affiliate.id);
    console.log("Payments:", payments.length);
    
    console.log("=== TEST COMPLETED ===");
    return { success: true, message: "All tests passed" };
    
  } catch (error) {
    console.error("Test failed:", error);
    return { success: false, error: error.message };
  }
}

// ============================================
// CREATE ALL SHEETS FUNCTION
// ============================================

function createAllSheets() {
  try {
    const ss = getSpreadsheet_();
    
    const sheets = [
      { name: SHEET_NAMES.CONFIG, headers: ['key', 'value', 'description'] },
      { name: SHEET_NAMES.USERS, headers: ['ID', 'NAME', 'EMAIL', 'ROLE', 'DATABASE_ID', 'STATUS', 'PRICING_TIER', 'LOCATION'] },
      { name: SHEET_NAMES.AFFILIATES, headers: ['ID', 'NAME', 'EMAIL', 'LOGO', 'COLOR', 'IS_ACTIVE', 'ADDRESS', 'PHONE', 'LICENSE'] },
      { name: SHEET_NAMES.PATIENTS, headers: ['ID', 'AFFILIATE_ID', 'FULL_NAME', 'DOB', 'PHONE', 'STREET', 'CITY', 'STATE', 'ZIP', 'NOTES', 'CREATED_AT', 'CREATED_BY', 'LOCATION'] },
      { name: SHEET_NAMES.DRUGS, headers: ['ID', 'NAME', 'DESCRIPTION', 'CATEGORY_ID', 'IS_ACTIVE', 'CREATED_BY', 'IS_CUSTOM', 'TIER_1_PRICE', 'PREMIER_PRICE', 'APPROVAL_STATUS'] },
      { name: SHEET_NAMES.DRUG_CATEGORIES, headers: ['ID', 'NAME', 'DESCRIPTION', 'IS_ACTIVE'] },
      { name: SHEET_NAMES.QUANTITY_PRICING, headers: ['ID', 'DRUG_ID', 'PRICING_TIER', 'MIN_QTY', 'MAX_QTY', 'PRICE'] },
      { name: SHEET_NAMES.PRESCRIPTIONS, headers: ['RX_ID', 'AFFILIATE_ID', 'PATIENT_ID', 'DATE_TIME', 'SHIP_TO', 'BILLING_TYPE', 'SIGNATURE', 'SIGNATURE_TYPE', 'DIGITAL_SIGNATURE', 'INSTRUCTIONS', 'NOTES', 'TOTAL', 'STATUS', 'PDF_URL', 'EMAIL_STATUS', 'PAYMENT_STATUS', 'STRIPE_PAYMENT_INTENT_ID', 'FAX_STATUS'] },
      { name: SHEET_NAMES.PRESCRIPTION_LINES, headers: ['LINE_ID', 'RX_ID', 'DRUG_ID', 'DRUG_NAME', 'QUANTITY', 'UNIT_PRICE', 'LINE_TOTAL', 'PRICE_SOURCE', 'INSTRUCTIONS', 'COMMENTS'] },
      { name: SHEET_NAMES.SYSTEM_LOG, headers: ['LOG_ID', 'ENTITY', 'ENTITY_ID', 'ACTION', 'ACTOR', 'TIMESTAMP', 'PAYLOAD'] },
      { name: SHEET_NAMES.PAYMENTS, headers: ['PAYMENT_ID', 'RX_ID', 'AMOUNT', 'CURRENCY', 'STATUS', 'CREATED_AT', 'UPDATED_AT', 'STRIPE_PAYMENT_INTENT_ID', 'STRIPE_CLIENT_SECRET', 'CUSTOMER_EMAIL', 'AFFILIATE_ID'] },
      { name: SHEET_NAMES.STRIPE_TRANSACTIONS, headers: ['TRANSACTION_ID', 'RX_ID', 'STRIPE_PAYMENT_INTENT_ID', 'AMOUNT', 'CURRENCY', 'STATUS', 'CREATED_AT', 'UPDATED_AT', 'CUSTOMER_EMAIL', 'DESCRIPTION', 'REFUND_STATUS', 'REFUND_AMOUNT'] }
    ];

    sheets.forEach(sheetInfo => {
      let sheet = ss.getSheetByName(sheetInfo.name);
      if (!sheet) {
        sheet = ss.insertSheet(sheetInfo.name);
        sheet.getRange(1, 1, 1, sheetInfo.headers.length).setValues([sheetInfo.headers]);
        // Format header row
        sheet.getRange(1, 1, 1, sheetInfo.headers.length).setFontWeight('bold').setBackground('#f3f4f6');
      }
    });

    // Add initial config data
    initializeConfigData();
    
    return { success: true, message: 'All sheets created successfully' };
  } catch (error) {
    console.error('Error creating sheets:', error);
    return { success: false, error: error.message };
  }
}

function initializeConfigData() {
  const ss = getSpreadsheet_();
  const sheet = getSheet_(ss, SHEET_NAMES.CONFIG);
  
  const configData = [
    ['ADMIN_EMAIL', 'admin@pehrusa.com', 'Administrator email'],
    ['COMPANY_NAME', 'PEHR Pharmacy', 'Company name for PDF'],
    ['PDF_FOLDER_ID', '', 'Drive folder ID for PDF storage'],
    ['FAX_EMAIL', '', 'Fax email address'],
    ['ADMIN_EMAILS', 'developer@pehrusa.com,admin@pehrusa.com', 'Admin user emails']
  ];
  
  // Clear existing data and add headers
  sheet.clear();
  sheet.getRange(1, 1, 1, 3).setValues([['key', 'value', 'description']]);
  sheet.getRange(1, 1, 1, 3).setFontWeight('bold').setBackground('#f3f4f6');
  
  // Add config data
  if (sheet.getLastRow() === 1) {
    sheet.getRange(2, 1, configData.length, 3).setValues(configData);
  }
}