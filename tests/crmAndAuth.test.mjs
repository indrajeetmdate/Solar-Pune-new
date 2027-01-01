import test from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

test("Solar Calculator - Cloned User Authentication, Customer Mode & Solar CRM Suite", async (t) => {
  const htmlPath = path.join(projectRoot, "index.html");
  const htmlContent = fs.readFileSync(htmlPath, "utf-8");

  // Create isolated DOM environment
  const dom = new JSDOM(htmlContent, {
    url: "http://localhost:5173",
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true
  });

  const { window } = dom;
  const { document, localStorage } = window;

  // Mock essential canvas and layout methods for JSDOM
  if (!window.HTMLCanvasElement.prototype.getContext) {
    window.HTMLCanvasElement.prototype.getContext = () => ({
      clearRect: () => {},
      beginPath: () => {},
      rect: () => {},
      arc: () => {},
      fill: () => {},
      stroke: () => {},
      drawImage: () => {},
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      setLineDash: () => {},
      measureText: () => ({ width: 50 }),
      fillText: () => {},
      strokeText: () => {}
    });
  }

  // Setup globals for module loading
  global.window = window;
  global.document = document;
  global.localStorage = localStorage;
  global.alert = () => {};
  window.alert = () => {};
  global.confirm = () => true;
  window.confirm = () => true;

  // Import CRM module
  const crmModule = await import("../src/crm.js");
  const {
    CLONED_APP_USERS,
    CRM_STATUS_MAP,
    authenticateInternalUser,
    fetchCrmLeads,
    saveCrmLeadLocallyAndRemote,
    addNoteToLead,
    deleteCrmLeadById,
    syncSavedCustomersWithLeads,
    syncCustomerDataToSavedProposals
  } = crmModule;

  // Import main app module
  const appModule = await import("../src/app.js");

  await t.test("1. Enterprise Cloned User Authentication", async () => {
    // Verify cloned users list
    assert.equal(CLONED_APP_USERS.length, 13, "Must clone all 13 enterprise users from database");
    
    const adminUser = CLONED_APP_USERS.find(u => u.username === "indrajeet.date@cnergy.co.in");
    assert.ok(adminUser, "Indrajeet Date must exist in cloned users");
    assert.equal(adminUser.role, "admin");

    const billingUser = CLONED_APP_USERS.find(u => u.username === "anujmagdum@cnergy.co.in");
    assert.ok(billingUser, "Anuj Magdum must exist in cloned users");
    assert.equal(billingUser.role, "billing");

    // Test valid credentials for admin
    const auth1 = await authenticateInternalUser("indrajeet.date@cnergy.co.in", "thisisbusiness");
    assert.equal(auth1.success, true, "Valid admin credentials must authenticate successfully");
    assert.equal(auth1.user.username, "indrajeet.date@cnergy.co.in");
    assert.equal(auth1.user.name, "Indrajeet Date");
    assert.equal(auth1.user.password, undefined, "Password must not be returned in user session");

    // Test valid credentials for billing
    const auth2 = await authenticateInternalUser("anujmagdum@cnergy.co.in", "anujmagdum2744");
    assert.equal(auth2.success, true, "Valid billing user credentials must authenticate successfully");
    assert.equal(auth2.user.role, "billing");

    // Test valid credentials for sales/user
    const auth3 = await authenticateInternalUser("santosh@cnergy.co.in", "12345678");
    assert.equal(auth3.success, true, "Valid sales user credentials must authenticate successfully");

    // Test invalid password
    const authInvalid = await authenticateInternalUser("indrajeet.date@cnergy.co.in", "wrongPassword");
    assert.equal(authInvalid.success, false, "Invalid password must be rejected");

    // Test that deprecated passphrase 'solar2026' is strictly rejected
    const authLegacy = await authenticateInternalUser("solar2026", "solar2026");
    assert.equal(authLegacy.success, false, "Legacy passphrase 'solar2026' must be rejected");
    const authLegacy2 = await authenticateInternalUser("indrajeet.date@cnergy.co.in", "solar2026");
    assert.equal(authLegacy2.success, false, "'solar2026' must be invalid as account password");
  });

  await t.test("2. Customer Mode ('Make Your Own Estimate') Isolation & Local-Only Persistence", async () => {
    // Switch to customer mode
    window.setCustomerMode();

    const easyBtn = document.getElementById("easyModeButton");
    const intBtn = document.getElementById("internalModeButton");
    const userBadge = document.getElementById("loggedInUserBadge");

    assert.ok(easyBtn.classList.contains("active"), "Customer mode button must be active");
    assert.ok(!intBtn.classList.contains("active"), "Internal mode button must NOT be active in customer mode");
    assert.equal(userBadge.style.display, "none", "User session badge must be hidden in customer mode");

    // Verify Engineering Suite tabs are strictly hidden from customers
    const cadTabBtn = document.getElementById("workspaceTabCadBtn");
    const propTabBtn = document.getElementById("workspaceTabProposalBtn");
    const bldgTabBtn = document.getElementById("workspaceTabBuildingBtn");
    const crmTabBtn = document.getElementById("workspaceTabCrmBtn");

    assert.equal(cadTabBtn.style.display, "none", "Rooftop CAD tab MUST be hidden in Customer Mode");
    assert.equal(propTabBtn.style.display, "none", "Proposal & Export customization MUST be hidden in Customer Mode");
    assert.equal(bldgTabBtn.style.display, "none", "Society Building Studio tab MUST be hidden in Customer Mode");
    assert.equal(crmTabBtn.style.display, "none", "Solar CRM tab MUST be hidden in Customer Mode");

    // Verify Rooftop CAD pane is strictly hidden and Sizing pane is active in Customer Mode
    const paneCad = document.getElementById("paneCad");
    const paneSizing = document.getElementById("paneSizing");
    assert.equal(paneCad.style.display, "none", "Rooftop CAD pane MUST be display: none in Customer Mode");
    assert.ok(!paneCad.classList.contains("active"), "Rooftop CAD pane must NOT have active class in Customer Mode");
    assert.equal(paneSizing.style.display, "block", "Sizing pane must be visible in Customer Mode");
    assert.ok(paneSizing.classList.contains("active"), "Sizing pane must have active class in Customer Mode");

    // Verify Pricing & System Settings button is strictly hidden from customers
    const sidebarTabRates = document.getElementById("sidebarTabRatesBtn");
    assert.equal(sidebarTabRates.style.display, "none", "Pricing & Settings button must be hidden in Customer Mode");
    const sidebarTabInputs = document.getElementById("sidebarTabInputsBtn");
    assert.ok(sidebarTabInputs.classList.contains("active"), "Project Inputs button must be active in Customer Mode");

    // Verify Compulsory First-Time Visitor Registration Gate in Customer Mode
    const gateModal = document.getElementById("customerRegistrationGateModal");
    assert.ok(gateModal, "Customer registration gate modal must exist");
    assert.notEqual(gateModal.style.display, "none", "Customer gate modal must be displayed for first-time visitors");

    const gateNameInput = document.getElementById("gateCustomerName");
    const gatePhoneInput = document.getElementById("gateCustomerPhone");
    const gateCityInput = document.getElementById("gateCustomerCity");
    const gateSubmitBtn = document.getElementById("gateSubmitBtn");
    const gateErrEl = document.getElementById("gateRegistrationError");

    // Attempt submission with empty values
    gateNameInput.value = "";
    gatePhoneInput.value = "";
    gateSubmitBtn.click();
    assert.notEqual(gateErrEl.style.display, "none", "Error message must show when submitting empty gate form");

    // Attempt submission with invalid phone number
    gateNameInput.value = "Vikram Deshmukh";
    gatePhoneInput.value = "12345";
    gateSubmitBtn.click();
    assert.notEqual(gateErrEl.style.display, "none", "Error message must show when phone is not a valid 10-digit number");

    // Submit with valid credentials
    gatePhoneInput.value = "9822123456";
    gateCityInput.value = "Kothrud, Pune";
    await window.submitCustomerVisitorGate();

    assert.equal(gateModal.style.display, "none", "Gate modal must close on successful registration");
    assert.equal(document.getElementById("customerName").value, "Vikram Deshmukh", "Gate submission must update customerName input");
    assert.equal(document.getElementById("mobileNumber").value, "9822123456", "Gate submission must update mobileNumber input");

    const storedVisitor = JSON.parse(localStorage.getItem("solar_customer_visitor"));
    assert.ok(storedVisitor, "Visitor profile must be saved to localStorage");
    assert.equal(storedVisitor.name, "Vikram Deshmukh");
    assert.equal(storedVisitor.phone, "9822123456");

    // Verify returning visitors do NOT get prompted with gate modal
    window.checkCustomerVisitorGate();
    assert.equal(gateModal.style.display, "none", "Returning registered visitors must not be blocked by gate modal");

    // Verify Customer estimate CTA banner is shown in Sizing
    const custBanner = document.getElementById("customerEstimateCtaBanner");
    assert.notEqual(custBanner.style.display, "none", "Customer CTA banner must be visible in Customer Mode");

    // Verify Server Sync buttons are hidden; Local save/load buttons are visible
    const saveServerBtn = document.getElementById("sidebarSaveProposalBtn");
    const loadServerBtn = document.getElementById("openLoadProposalModalButton");
    const cloneServerBtn = document.getElementById("sidebarCloneProposalBtn");
    const saveCustBtn = document.getElementById("customerSaveLocalBtn");
    const loadCustBtn = document.getElementById("customerLoadLocalBtn");

    assert.equal(saveServerBtn.style.display, "none", "Server Save Data button must be hidden in Customer Mode");
    assert.equal(loadServerBtn.style.display, "none", "Server Load Data button must be hidden in Customer Mode");
    assert.equal(cloneServerBtn.style.display, "none", "Server Clone button must be hidden in Customer Mode");
    assert.notEqual(saveCustBtn.style.display, "none", "Customer local Save Estimate button must be visible");
    assert.notEqual(loadCustBtn.style.display, "none", "Customer local Load Estimate button must be visible");

    // Test Customer Local-only saving and loading
    document.getElementById("customerName").value = "Pooja Deshmukh";
    document.getElementById("mobileNumber").value = "9822100000";
    document.getElementById("monthlyBill").value = "4200";
    document.getElementById("monthlyUnits").value = "380";
    document.getElementById("sanctionedLoad").value = "4";

    saveCustBtn.click();

    const savedLocalEstimateRaw = localStorage.getItem("solar_customer_estimate");
    assert.ok(savedLocalEstimateRaw, "Customer estimate must be saved to localStorage");
    const savedLocalEstimate = JSON.parse(savedLocalEstimateRaw);
    assert.equal(savedLocalEstimate.customerName, "Pooja Deshmukh");
    assert.equal(savedLocalEstimate.monthlyBill, "4200");

    // Clear inputs and reload from local storage
    document.getElementById("customerName").value = "Temporary Name";
    document.getElementById("monthlyBill").value = "9999";
    
    loadCustBtn.click();

    assert.equal(document.getElementById("customerName").value, "Pooja Deshmukh", "Local load must restore customer name");
    assert.equal(document.getElementById("monthlyBill").value, "4200", "Local load must restore monthly bill");
  });

  await t.test("3. Internal Mode Switch & Enterprise Authentication Workflow", async () => {
    // Open internal dialog
    window.openInternalDialog();
    const pwdDialog = document.getElementById("passwordDialog");
    assert.notEqual(pwdDialog.style.display, "none", "Login dialog must be visible");

    // Select Indrajeet Date from quick dropdown
    const quickSelect = document.getElementById("loginUserQuickSelect");
    quickSelect.value = "indrajeet.date@cnergy.co.in";
    quickSelect.dispatchEvent(new window.Event("change"));

    assert.equal(document.getElementById("internalUsername").value, "indrajeet.date@cnergy.co.in", "Quick select must prefill username");

    // Enter wrong password
    document.getElementById("internalPassword").value = "badpass";
    await window.unlockInternal();
    const errEl = document.getElementById("passwordError");
    assert.ok(!errEl.classList.contains("hidden"), "Password error message must appear on failed login");

    // Enter correct password and unlock
    document.getElementById("internalPassword").value = "thisisbusiness";
    await window.unlockInternal();

    assert.equal(pwdDialog.style.display, "none", "Login dialog must close on successful authentication");
    assert.ok(document.getElementById("internalModeButton").classList.contains("active"), "Internal mode button must be active");

    // Check user session badge in header
    const userBadge = document.getElementById("loggedInUserBadge");
    const userNameSpan = document.getElementById("loggedInUserName");
    assert.notEqual(userBadge.style.display, "none", "User session badge must be visible in header");
    assert.ok(userNameSpan.textContent.includes("Indrajeet Date"), "User session badge must show authenticated user's name");

    // Verify Engineering Suite tabs are unlocked for internal users
    assert.notEqual(document.getElementById("workspaceTabCadBtn").style.display, "none", "Rooftop CAD tab must be visible for internal team");
    assert.notEqual(document.getElementById("workspaceTabProposalBtn").style.display, "none", "Proposal & Export tab must be visible for internal team");
    assert.notEqual(document.getElementById("workspaceTabCrmBtn").style.display, "none", "Solar CRM tab must be visible for internal team");

    // Verify Server Sync buttons are visible; local customer buttons are hidden
    assert.notEqual(document.getElementById("sidebarSaveProposalBtn").style.display, "none", "Server Save button must be visible for internal team");
    assert.notEqual(document.getElementById("openLoadProposalModalButton").style.display, "none", "Server Load button must be visible for internal team");
    assert.equal(document.getElementById("customerSaveLocalBtn").style.display, "none", "Customer local save button must be hidden in internal mode");

    // Verify internal login switches to CRM-only landing home screen (Project Inputs hidden!)
    const paneCrm = document.getElementById("paneCrm");
    const mainLayout = document.getElementById("mainLayout");
    const sidebarPanel = document.getElementById("sidebarPanel");
    assert.ok(paneCrm.classList.contains("active"), "CRM pane must be active on internal login");
    assert.equal(paneCrm.style.display, "block", "CRM pane must be visible on internal login");
    assert.ok(mainLayout.classList.contains("crm-only-homescreen"), "Main homescreen must be CRM-only (no Project Inputs)");
    assert.equal(sidebarPanel.style.display, "none", "Project Inputs sidebar must be hidden on CRM homescreen");

    // Verify Pricing & System Settings button is unlocked and visible in internal mode
    const sidebarTabRates = document.getElementById("sidebarTabRatesBtn");
    assert.notEqual(sidebarTabRates.style.display, "none", "Pricing & Settings button must be visible in internal mode");
    const sidebarTabInputs = document.getElementById("sidebarTabInputsBtn");
    assert.ok(sidebarTabInputs.classList.contains("active"), "Project Inputs button must be active by default");

    // Verify '+ Start New Proposal' pops up Required Proposal Essentials iframe WITHOUT unlocking Project Inputs yet
    const newProposalBtn = document.getElementById("crmBottomNewProposalBtn");
    const iframeDialog = document.getElementById("newProposalIframeDialog");
    const essentialsIframe = document.getElementById("newProposalEssentialsIframe");
    assert.ok(newProposalBtn && iframeDialog && essentialsIframe, "New Proposal button & essentials iframe dialog must exist");
    newProposalBtn.click();
    assert.ok(iframeDialog.open || iframeDialog.hasAttribute("open") || iframeDialog.style.display === "block", "Clicking New Proposal must open essentials iframe dialog");
    const iframeSrcdoc = essentialsIframe.getAttribute("srcdoc") || "";
    assert.ok(iframeSrcdoc.includes("Customer Name *") && iframeSrcdoc.includes("Monthly Bill"), "Iframe must display Required Proposal Essentials form");
    assert.ok(iframeSrcdoc.includes("Scan Bill &amp; OCR") && iframeSrcdoc.includes('id="iframeBillUpload"') && iframeSrcdoc.includes('id="iframeSaveBillToDrive"'), "Iframe must include Scan Bill & OCR uploader with Drive save toggle");
    assert.ok(iframeSrcdoc.includes("dc_energy_essentials_bill") && iframeSrcdoc.includes("dc_energy_essentials_bill_result"), "Iframe must wire bill OCR postMessage protocol");
    assert.equal(sidebarPanel.style.display, "none", "Project Inputs must remain hidden while iframe form is unfilled");

    // Verify embedded iframe script has valid JavaScript syntax
    const scriptMatch = iframeSrcdoc.match(/<script>([\s\S]*?)<\/script>/i);
    assert.ok(scriptMatch, "Iframe must include inline script");
    assert.doesNotThrow(() => new Function(scriptMatch[1]), "Iframe inline JS must be syntactically valid");

    // Verify Scan Bill & OCR processing in New Proposal Setup iframe (including LT-II Commercial auto-detection!)
    assert.equal(typeof window.processBillForNewProposalEssentials, "function", "window.processBillForNewProposalEssentials must be exposed");
    const FileCtor = typeof window.File === "function" ? window.File : File;
    const sampleCommercialBill = new FileCtor(
      [
        "Consumer Name: M/S OM ENTERPRISES\n" +
        "Consumer No: 160260099988\n" +
        "Tariff Category: LT-II Commercial\n" +
        "Sanctioned Load: 10 kW\n" +
        "Billing Units: 1200 kWh\n" +
        "Net Payable Amount: Rs 18500\n" +
        "Phase: 3 Phase\n"
      ],
      "om_commercial_bill.txt",
      { type: "text/plain" }
    );
    const ocrOut = await window.processBillForNewProposalEssentials({
      file: sampleCommercialBill,
      filename: sampleCommercialBill.name,
      mimeType: "text/plain",
      sizeBytes: sampleCommercialBill.size,
      saveToDrive: true,
      mode: "single",
    });
    assert.equal(ocrOut.ok, true, `Bill OCR processing must succeed on sample bill (got: ${ocrOut.error || "unknown"})`);
    assert.equal(ocrOut.fields.consumerNo, "160260099988", "Extracted consumer number must be returned");

    // Incomplete submission must be rejected and keep Project Inputs locked
    assert.equal(window.applyProposalEssentialsFromIframe({ mode: "single", customerName: "", monthlyUnits: 0 }), false, "Incomplete essentials must not unlock Project Inputs");
    assert.equal(sidebarPanel.style.display, "none", "Project Inputs must remain hidden after incomplete submission");

    // Valid submission closes iframe, unlocks Project Inputs on left, and opens Solar Portal on right
    assert.equal(window.applyProposalEssentialsFromIframe({
      mode: "single",
      customerName: "Kulkarni Solar Home",
      sanctionedLoad: "5",
      consumerCategory: "LT-I",
      connectionPhase: "1-phase",
      monthlyUnits: "480",
      monthlyBill: "5600",
      goal: "ongrid",
      roofArea: "650",
      panelType: "dcr",
      subsidyCategory: "individual",
      panelMake: "Adani",
      panelWp: "630",
      panelRate: "25.5",
      paymentMode: "upfront",
    }), true, "Valid essentials must succeed and unlock workspace");
    assert.ok(!iframeDialog.open && !iframeDialog.hasAttribute("open"), "Iframe dialog must close after valid submission");
    assert.ok(!mainLayout.classList.contains("crm-only-homescreen"), "CRM-only layout class must be removed after filling essentials");
    assert.notEqual(sidebarPanel.style.display, "none", "Project Inputs sidebar must be unlocked on the left");
    assert.ok(document.getElementById("paneSizing").classList.contains("active"), "Pune Rooftop Solar Portal must open on the right");
    assert.equal(document.getElementById("customerName").value, "Kulkarni Solar Home", "Customer name must sync from iframe");
    assert.equal(document.getElementById("monthlyUnits").value, "480", "Monthly units must sync from iframe");

    // Verify CRM Bottom Proposal Navigation Banner & Enter Proposals Screen button
    document.getElementById("workspaceTabCrmBtn").click();
    assert.equal(sidebarPanel.style.display, "none", "Returning to CRM tab must hide Project Inputs again");
    const crmBottomBanner = document.getElementById("crmBottomProposalBanner");
    assert.ok(crmBottomBanner, "CRM bottom proposal action card banner must exist");
    const enterProposalsBtn = document.getElementById("crmBottomEnterProposalsBtn");
    assert.ok(enterProposalsBtn, "Enter Proposals Screen button must exist");
    enterProposalsBtn.click();
    assert.ok(document.getElementById("paneProposal").classList.contains("active"), "Clicking Enter Proposals button must navigate to proposal screen");
    assert.notEqual(sidebarPanel.style.display, "none", "Project Inputs must show on proposal screen");

    // Test Sidebar Sub-Filters for Project Inputs (1. Required, 2. Not Required, 3. More Details, All)
    const subFilterReq = document.getElementById("subFilterReqBtn");
    const subFilterNotReq = document.getElementById("subFilterNotReqBtn");
    const subFilterMore = document.getElementById("subFilterMoreBtn");
    const subFilterAll = document.getElementById("subFilterAllBtn");
    const reqGroup = document.getElementById("requiredFieldsGroup");
    const notReqGroup = document.getElementById("notRequiredFieldsGroup");
    const advDrawer = document.getElementById("advancedOptionsDrawer");

    // 1. Required filter
    subFilterReq.click();
    assert.notEqual(reqGroup.style.display, "none", "Required fields must be visible under '1. Required' filter");
    assert.equal(notReqGroup.style.display, "none", "Not required fields must be hidden under '1. Required' filter");
    assert.equal(advDrawer.style.display, "none", "More details must be hidden under '1. Required' filter");

    // 2. Not Required filter
    subFilterNotReq.click();
    assert.equal(reqGroup.style.display, "none", "Required fields must be hidden under '2. Not Required' filter");
    assert.notEqual(notReqGroup.style.display, "none", "Not required fields must be visible under '2. Not Required' filter");
    assert.equal(advDrawer.style.display, "none", "More details must be hidden under '2. Not Required' filter");

    // 3. More Details filter
    subFilterMore.click();
    assert.equal(reqGroup.style.display, "none", "Required fields must be hidden under '3. More Details' filter");
    assert.equal(notReqGroup.style.display, "none", "Not required fields must be hidden under '3. More Details' filter");
    assert.notEqual(advDrawer.style.display, "none", "Advanced drawer must be visible under '3. More Details' filter");
    assert.equal(advDrawer.open, true, "Advanced drawer must be open under '3. More Details' filter");

    // All filter
    subFilterAll.click();
    assert.notEqual(reqGroup.style.display, "none", "Required fields must be visible under 'All' filter");
    assert.notEqual(notReqGroup.style.display, "none", "Not required fields must be visible under 'All' filter");
    assert.notEqual(advDrawer.style.display, "none", "More details must be visible under 'All' filter");

    // Switch between Project Inputs and Pricing & Settings
    sidebarTabRates.click();
    assert.equal(document.getElementById("catSectionRates").style.display, "block", "Pricing & Settings category must be visible when clicked");
    assert.equal(document.getElementById("catSectionContact").style.display, "none", "Project Inputs category must be hidden when Pricing & Settings is active");
    assert.equal(document.getElementById("sidebarSubFilterRow").style.display, "none", "Sub-filters must be hidden in Pricing & Settings view");

    sidebarTabInputs.click();
    assert.equal(document.getElementById("catSectionContact").style.display, "block", "Project Inputs category must be visible when clicked");
    assert.equal(document.getElementById("catSectionRates").style.display, "none", "Pricing & Settings must be hidden when Project Inputs is active");
    assert.notEqual(document.getElementById("sidebarSubFilterRow").style.display, "none", "Sub-filters must be visible in Project Inputs view");
  });

  await t.test("4. Solar CRM Leads Management, Status Workflow & Notes Timeline", async () => {
    // Open CRM tab and render
    document.getElementById("workspaceTabCrmBtn").click();
    await window.renderCrmDashboard();

    // Check KPI Ribbon elements
    const kpiTotal = document.getElementById("crmKpiTotalLeads");
    const kpiVisits = document.getElementById("crmKpiVisitsDone");
    const kpiProps = document.getElementById("crmKpiProposalsSent");
    const kpiWon = document.getElementById("crmKpiWon");
    const kpiVal = document.getElementById("crmKpiPipelineVal");

    assert.ok(Number(kpiTotal.textContent) >= 4, "Must show at least 4 initial CRM leads");
    assert.ok(Number(kpiVisits.textContent) >= 1, "Must show Site Visits Done count");
    assert.ok(Number(kpiProps.textContent) >= 1, "Must show Proposals Sent count");
    assert.ok(kpiVal.textContent.includes("₹"), "Pipeline value must be formatted with ₹ symbol");

    // Check leads table rows
    const tbody = document.getElementById("crmLeadsTableBody");
    assert.ok(tbody.children.length >= 4, "Leads table must render lead rows");

    // Filter by 'site_visit_done' tab
    const visitDoneTab = document.querySelector('.crm-filter-btn[data-filter="site_visit_done"]');
    assert.ok(visitDoneTab, "Site Visit Done filter tab must exist");
    visitDoneTab.click();
    await window.renderCrmDashboard("site_visit_done");

    await new Promise(r => setTimeout(r, 50));
    const filteredRows = tbody.querySelectorAll("tr");
    assert.ok(filteredRows.length >= 1, "Filtered table must show only Site Visit Done leads");

    // Change status of first lead to 'proposal_sent'
    const statusSelect = tbody.querySelector(".crm-status-select");
    assert.ok(statusSelect, "Lead row must have status select dropdown");
    const leadId = statusSelect.dataset.leadId;
    
    await window.handleCrmStatusChange(leadId, "proposal_sent");
    const leadsAfterStatus = await fetchCrmLeads();
    const updatedLead = leadsAfterStatus.find(l => l.id === leadId);
    assert.equal(updatedLead.status, "proposal_sent", "Lead status must be updated to proposal_sent");

    // Add note to lead
    await addNoteToLead(leadId, "Customer approved 3.3kW layout. Sent draft proposal.", "Indrajeet Date", "proposal_sent");
    const leadsAfterNote = await fetchCrmLeads();
    const leadWithNote = leadsAfterNote.find(l => l.id === leadId);
    assert.ok(leadWithNote.notes.some(n => n.text.includes("Customer approved 3.3kW layout")), "Timeline must contain newly added note");

    // Create a new lead via CRM New Lead Modal
    document.getElementById("newLeadName").value = "Amit Deshpande";
    document.getElementById("newLeadPhone").value = "9822998877";
    document.getElementById("newLeadEmail").value = "amit@deshpande.net";
    document.getElementById("newLeadAddress").value = "Kothrud, Pune";
    document.getElementById("newLeadCapacity").value = "5.0";
    document.getElementById("newLeadNotes").value = "Customer requested rooftop solar quotation.";

    await window.submitCrmNewLead();

    const leadsAfterNew = await fetchCrmLeads();
    const created = leadsAfterNew.find(l => l.customer_name === "Amit Deshpande");
    assert.ok(created, "Newly created lead must exist in CRM leads registry");
    assert.equal(created.mobile_number, "9822998877");
    assert.equal(created.status, "lead");

    // Test 1-click loading lead into Proposal Maker
    await window.loadLeadIntoProposalMaker(created.id);

    assert.equal(document.getElementById("customerName").value, "Amit Deshpande", "Customer Name must be loaded into proposal inputs");
    assert.equal(document.getElementById("mobileNumber").value, "9822998877", "Mobile number must be loaded into proposal inputs");
    assert.equal(document.getElementById("customerAddress").value, "Kothrud, Pune", "Customer address must be loaded into proposal inputs");
  });

  await t.test("5. CRM Previous Proposals Archive Table", async () => {
    // Save sample proposal to local storage
    const sampleProposal = {
      id: "prop-arch-001",
      proposalSerialNo: "DC/2026-27/PROP-9999",
      customerName: "Sanjay Kulkarni",
      mobileNumber: "9822554433",
      customerAddress: "Aundh, Pune",
      sanctionedLoad: 6,
      systemCapacityKw: 4.4,
      totalCost: 260000,
      savedAt: new Date().toISOString(),
      stateData: {
        formValues: { customerName: "Sanjay Kulkarni" },
        input: { customerName: "Sanjay Kulkarni", mobileNumber: "9822554433" }
      }
    };
    localStorage.setItem("solar_saved_proposals", JSON.stringify([sampleProposal]));

    // Open CRM archive tab
    const archiveTab = document.querySelector('.crm-filter-btn[data-filter="proposals_archive"]');
    assert.ok(archiveTab, "Proposals Archive tab must exist");
    archiveTab.click();

    await new Promise(r => setTimeout(r, 50));

    const archiveWrapper = document.getElementById("crmProposalsTableWrapper");
    assert.notEqual(archiveWrapper.style.display, "none", "Proposals archive table must be displayed");

    const archiveBody = document.getElementById("crmProposalsTableBody");
    assert.ok(archiveBody.children.length >= 1, "Archive table must list saved proposals");
    assert.ok(archiveBody.innerHTML.includes("DC/2026-27/PROP-9999"), "Archive table must display proposal serial number");
    assert.ok(archiveBody.innerHTML.includes("Sanjay Kulkarni"), "Archive table must display customer name");

    // Regression: Clicking Archive Load button must load proposal without restoreProposalState error
    const archiveLoadBtn = archiveBody.querySelector(".crm-archive-load-btn");
    assert.ok(archiveLoadBtn, "Archive row must include Load button");
    archiveLoadBtn.click();
    assert.equal(document.getElementById("customerName")?.value, "Sanjay Kulkarni", "Archive Load button must restore customer name into workspace");

    // Switch back to archive and test Archive PDF button
    window.renderCrmDashboard();
    archiveTab.click();
    await new Promise(r => setTimeout(r, 30));
    const archivePdfBtn = document.getElementById("crmProposalsTableBody")?.querySelector(".crm-archive-pdf-btn");
    assert.ok(archivePdfBtn, "Archive row must include PDF button");
    archivePdfBtn.click();
    assert.ok(document.getElementById("paneProposal")?.classList.contains("active"), "Archive PDF button must open proposal pane");
  });

  await t.test("6. Customer Free Site Visit Request Submission", async () => {
    // Switch back to customer mode
    window.setCustomerMode();

    // Trigger site visit modal
    window.openCustomerSiteVisitModal();
    const modal = document.getElementById("customerSiteVisitModal");
    assert.notEqual(modal.style.display, "none", "Site visit modal must open");

    document.getElementById("custModalName").value = "Deepak Gokhale";
    document.getElementById("custModalPhone").value = "9822334455";
    document.getElementById("custModalAddress").value = "Shivaji Nagar, Pune";
    document.getElementById("custModalNotes").value = "Available on Sunday morning for rooftop inspection.";

    await window.submitCustomerSiteVisitRequest();

    assert.equal(modal.style.display, "none", "Site visit modal must close after submission");

    let leads = await fetchCrmLeads();
    const siteVisitLead = leads.find(l => l.customer_name === "Deepak Gokhale");
    assert.ok(siteVisitLead, "Site visit request must be recorded as a CRM lead");
    assert.equal(siteVisitLead.mobile_number, "9822334455");
    assert.ok(siteVisitLead.notes.some(n => n.text.includes("Customer requested free site survey")), "Note must record online portal request");

    // Regression: Re-submitting with the same phone number must deduplicate & append note rather than duplicate lead
    document.getElementById("custModalName").value = "Deepak Gokhale";
    document.getElementById("custModalPhone").value = "9822334455";
    document.getElementById("custModalNotes").value = "Follow-up morning slot works too.";
    await window.submitCustomerSiteVisitRequest();
    leads = await fetchCrmLeads();
    const matching = leads.filter(l => (l.mobile_number || "").replace(/\D/g, "").slice(-10) === "9822334455");
    assert.equal(matching.length, 1, "Repeat site visit request for same phone must update existing CRM lead instead of duplicating");
    assert.ok(matching[0].notes.some(n => n.text.includes("Follow-up morning slot works too.")), "Second note must be appended to same CRM lead");
  });

  await t.test("7. Sync Saved Customer Proposals with CRM Leads, Edit Proposal in Proposal Screen & CRM Quick Edit Modal", async () => {
    // 1. Unlock internal mode
    window.openInternal();

    // 2. Setup a saved customer proposal in localStorage
    const testSavedProposal = {
      id: "prop-sync-test-7788",
      proposalSerialNo: "DC/2026-27/PROP-7788",
      customerName: "Kailash Patil",
      mobileNumber: "9822114477",
      emailAddress: "kailash.patil@gmail.com",
      customerAddress: "Pimple Saudagar, Pune",
      sanctionedLoad: 8,
      monthlyUnits: 720,
      monthlyBill: 8600,
      systemCapacityKw: 6.6,
      totalCost: 395000,
      savedAt: new Date().toISOString(),
      stateData: {
        formValues: {
          customerName: "Kailash Patil",
          mobileNumber: "9822114477",
          emailAddress: "kailash.patil@gmail.com",
          customerAddress: "Pimple Saudagar, Pune",
          sanctionedLoad: 8,
          monthlyUnits: 720,
          monthlyBill: 8600
        },
        input: {
          customerName: "Kailash Patil",
          mobileNumber: "9822114477",
          customerAddress: "Pimple Saudagar, Pune",
          sanctionedLoad: 8
        },
        reportDisplay: {
          proposalSerialNo: "DC/2026-27/PROP-7788"
        }
      }
    };

    // Store into localStorage saved proposals
    let savedProps = [];
    try {
      const raw = localStorage.getItem("solar_saved_proposals");
      if (raw) savedProps = JSON.parse(raw);
    } catch (_) {}
    savedProps = [testSavedProposal, ...savedProps];
    localStorage.setItem("solar_saved_proposals", JSON.stringify(savedProps));

    // 3. Render CRM Dashboard (triggers automatic proposal sync)
    await window.renderCrmDashboard("all");

    // Verify Kailash Patil was synced into CRM Leads
    const allLeads = await fetchCrmLeads();
    const syncedLead = allLeads.find(l => l.customer_name === "Kailash Patil" || l.proposal_serial_no === "DC/2026-27/PROP-7788");
    assert.ok(syncedLead, "Saved customer proposal must automatically sync into CRM Leads");
    assert.equal(syncedLead.proposal_serial_no, "DC/2026-27/PROP-7788", "Synced lead must have proposal serial number");
    assert.equal(syncedLead.status, "lead", "Synced lead with proposal must default to 'lead' (manually selectable) instead of auto-updating to 'proposal_sent'");
    assert.equal(syncedLead.system_capacity_kw, 6.6, "System capacity must be synced from proposal");
    assert.equal(syncedLead.estimated_cost, 395000, "Estimated cost must be synced from proposal");

    // Check table row for synced lead has '✏️ Edit Proposal' button
    const tbody = document.getElementById("crmLeadsTableBody");
    const kailashRow = Array.from(tbody.querySelectorAll("tr")).find(r => r.innerHTML.includes("Kailash Patil"));
    assert.ok(kailashRow, "Table must render row for synced customer");
    const editPropBtn = kailashRow.querySelector(".crm-edit-proposal-btn");
    assert.ok(editPropBtn, "Row must contain ✏️ Edit Proposal button");
    assert.equal(editPropBtn.dataset.proposalSerial, "DC/2026-27/PROP-7788");

    // 4. Test clicking '✏️ Edit Proposal' button: loads full proposal state and opens Proposal Screen
    await window.openAndEditLeadProposal(syncedLead.id);

    // Verify proposal screen tab is active
    const proposalTabBtn = document.getElementById("workspaceTabProposalBtn");
    const paneProposal = document.getElementById("paneProposal");
    assert.ok(proposalTabBtn.classList.contains("active"), "Proposal workspace tab must be active after clicking Edit Proposal");
    assert.ok(paneProposal.classList.contains("active"), "Proposal pane must be visible");

    // Verify customer data was restored in inputs
    assert.equal(document.getElementById("customerName").value, "Kailash Patil", "Customer name must be loaded into proposal");
    assert.equal(document.getElementById("mobileNumber").value, "9822114477", "Mobile number must be loaded into proposal");

    // 5. Test Quick Editing basic customer details directly from CRM screen
    await window.renderCrmDashboard();
    await window.openCrmEditLeadModal(syncedLead.id);

    const editModal = document.getElementById("crmEditLeadModal");
    assert.equal(editModal.style.display, "flex", "CRM Edit Lead modal must open");
    assert.equal(document.getElementById("editLeadName").value, "Kailash Patil");
    assert.equal(document.getElementById("editLeadPhone").value, "9822114477");
    assert.equal(document.getElementById("editLeadAddress").value, "Pimple Saudagar, Pune");

    const proposalBanner = document.getElementById("editLeadProposalBanner");
    assert.equal(proposalBanner.style.display, "flex", "Proposal banner in edit modal must be visible for lead with proposal");
    assert.equal(document.getElementById("editLeadProposalSerialText").textContent, "DC/2026-27/PROP-7788");

    // Update customer basic data
    document.getElementById("editLeadName").value = "Kailash Patil & Sons";
    document.getElementById("editLeadPhone").value = "9822114499";
    document.getElementById("editLeadAddress").value = "Wakad, Pune - 411057";
    document.getElementById("editLeadStatus").value = "won";
    document.getElementById("editLeadCapacity").value = "8.8";
    document.getElementById("editLeadCost").value = "520000";

    await window.submitCrmEditLead();

    assert.equal(editModal.style.display, "none", "CRM Edit Lead modal must close after saving");

    // Verify CRM lead updated
    const leadsAfterEdit = await fetchCrmLeads();
    const editedLead = leadsAfterEdit.find(l => l.id === syncedLead.id);
    assert.equal(editedLead.customer_name, "Kailash Patil & Sons", "Lead customer name must be updated in CRM");
    assert.equal(editedLead.mobile_number, "9822114499", "Lead phone must be updated in CRM");
    assert.equal(editedLead.customer_address, "Wakad, Pune - 411057", "Lead address must be updated in CRM");
    assert.equal(editedLead.status, "won", "Lead status must be updated to 'won' in CRM");
    assert.equal(editedLead.system_capacity_kw, 8.8, "Lead capacity must be updated in CRM");

    // Verify bi-directional sync to saved proposal in localStorage
    const savedAfterEdit = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
    const propAfterEdit = savedAfterEdit.find(p => p.proposalSerialNo === "DC/2026-27/PROP-7788");
    assert.ok(propAfterEdit, "Saved proposal must still exist in storage");
    assert.equal(propAfterEdit.customerName, "Kailash Patil & Sons", "Saved proposal customerName must be synchronized with CRM edit");
    assert.equal(propAfterEdit.mobileNumber, "9822114499", "Saved proposal mobileNumber must be synchronized with CRM edit");
    assert.equal(propAfterEdit.customerAddress, "Wakad, Pune - 411057", "Saved proposal customerAddress must be synchronized with CRM edit");

    // 6. Test deleting proposal from CRM lead
    window.confirm = () => true;
    await window.deleteLeadProposal(editedLead.id);

    // Verify proposal removed from saved proposals
    const savedAfterDelete = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
    const propAfterDelete = savedAfterDelete.find(p => p.proposalSerialNo === "DC/2026-27/PROP-7788");
    assert.equal(propAfterDelete, undefined, "Proposal must be deleted from storage");

    // Verify customer lead still exists in CRM but with proposal_serial_no detached
    const leadsAfterPropDelete = await fetchCrmLeads();
    const leadRetained = leadsAfterPropDelete.find(l => l.id === editedLead.id);
    assert.ok(leadRetained, "Customer lead must remain in CRM even when proposal is deleted");
    assert.equal(leadRetained.proposal_serial_no, null, "Proposal serial number must be cleared on lead");
    assert.ok(leadRetained.notes.some(n => n.text.includes("deleted")), "Lead timeline must record proposal deletion");
  });

  await t.test("8. CRM Status Persistence: No Reset Back to 'proposal_sent' & Server Race Guard", async () => {
    window.openInternal();

    // Seed a saved proposal so syncSavedCustomersWithLeads creates an attached record
    const propSerial = "DC/2026-27/PROP-8811";
    const savedProposal = {
      id: "prop-state-8811",
      proposalSerialNo: propSerial,
      customerName: "Rohan Joshi",
      mobileNumber: "9822776655",
      customerAddress: "Kothrud, Pune",
      sanctionedLoad: 5,
      systemCapacityKw: 4.4,
      totalCost: 250000,
      savedAt: new Date().toISOString(),
      stateData: {
        formValues: { customerName: "Rohan Joshi", mobileNumber: "9822776655" },
        input: { customerName: "Rohan Joshi", mobileNumber: "9822776655" },
        reportDisplay: { proposalSerialNo: propSerial }
      }
    };
    const existingSaved = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
    localStorage.setItem("solar_saved_proposals", JSON.stringify([savedProposal, ...existingSaved]));

    await window.renderCrmDashboard();
    let leads = await fetchCrmLeads();
    let rohan = leads.find(l => l.proposal_serial_no === propSerial);
    assert.ok(rohan, "Synced proposal lead must exist");
    assert.equal(rohan.status, "lead", "Brand-new synced proposal starts as 'lead' (manual selection)");

    // 1. User manually changes state to 'proposal_sent' and back to 'lead' -> re-sync MUST NOT override manual selection
    await window.handleCrmStatusChange(rohan.id, "proposal_sent");
    await syncSavedCustomersWithLeads();
    leads = await fetchCrmLeads();
    rohan = leads.find(l => l.proposal_serial_no === propSerial);
    assert.equal(rohan.status, "proposal_sent", "Manual change to 'proposal_sent' must persist");

    await window.handleCrmStatusChange(rohan.id, "lead");
    await syncSavedCustomersWithLeads();
    await window.renderCrmDashboard();
    leads = await fetchCrmLeads();
    rohan = leads.find(l => l.proposal_serial_no === propSerial);
    assert.equal(rohan.status, "lead", "Changing attached lead to 'lead' must NOT reset back to 'proposal_sent' on CRM re-render");

    // 2. User updates state via Notes Modal (#crmNewNoteTextarea & #crmNoteNewStatusSelect) and Quick State button
    await window.openCrmNotesModal(rohan.id);
    assert.equal(document.getElementById("crmNotesCustomerName")?.textContent, "Rohan Joshi", "Notes modal must populate customer name");
    const quickDoneBtn = document.querySelector('#crmNotesModal [data-set-status="site_visit_done"]');
    assert.ok(quickDoneBtn, "Quick Site Visit Done button must exist in Notes modal");
    quickDoneBtn.click();
    await new Promise(r => setTimeout(r, 40));
    await syncSavedCustomersWithLeads();
    leads = await fetchCrmLeads();
    rohan = leads.find(l => l.proposal_serial_no === propSerial);
    assert.equal(rohan.status, "site_visit_done", "Quick state update must persist 'site_visit_done'");

    document.getElementById("crmNewNoteTextarea").value = "Negotiation completed";
    document.getElementById("crmNoteNewStatusSelect").value = "won";
    document.getElementById("crmAddNoteSubmitBtn").click();
    await new Promise(r => setTimeout(r, 40));
    leads = await fetchCrmLeads();
    rohan = leads.find(l => l.proposal_serial_no === propSerial);
    assert.equal(rohan.status, "won", "Submitting note with status select must persist 'won'");

    // 3. Simulate live Supabase /api/crm round-trip delay & non-UUID -> UUID promotion
    const origFetch = globalThis.fetch;
    const serverUuid = "11111111-2222-4333-8444-555555555555";
    let serverDbRow = {
      id: serverUuid,
      customer_name: "Meera Nair",
      mobile_number: "9822889900",
      customer_address: "Baner, Pune",
      status: "proposal_sent",
      proposal_serial_no: "DC/2026-27/PROP-8812",
      notes: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    const syntheticId = "lead-sync-DC_2026-27_PROP-8812";
    const curLocal = JSON.parse(localStorage.getItem("solar_crm_leads") || "[]");
    localStorage.setItem("solar_crm_leads", JSON.stringify([{ ...serverDbRow, id: syntheticId }, ...curLocal]));

    try {
      globalThis.fetch = async (url, opts = {}) => {
        const u = String(url);
        if (u.startsWith("/api/crm")) {
          if (!opts.method || opts.method === "GET") {
            return {
              ok: true,
              json: async () => ({ success: true, data: [serverDbRow] })
            };
          }
          if (opts.method === "POST") {
            const payload = JSON.parse(opts.body || "{}");
            // Simulate slower server write (35ms) — previously GET ran BEFORE POST completed!
            await new Promise(r => setTimeout(r, 35));
            if (payload.action === "add_note" && payload.newStatus) {
              serverDbRow = {
                ...serverDbRow,
                status: payload.newStatus,
                notes: [{ id: "n_srv", text: payload.noteText, author: payload.authorName, created_at: new Date().toISOString() }, ...serverDbRow.notes],
                updated_at: new Date().toISOString()
              };
            }
            return {
              ok: true,
              json: async () => ({ success: true, data: serverDbRow })
            };
          }
        }
        return { ok: false, json: async () => ({ success: false }) };
      };

      // Trigger status change using synthetic ID -> must await POST and NOT be clobbered by GET returning old proposal_sent
      await window.handleCrmStatusChange(syntheticId, "site_visit_done");
      const postServerLeads = await fetchCrmLeads();
      const meera = postServerLeads.find(l => l.proposal_serial_no === "DC/2026-27/PROP-8812");
      assert.ok(meera, "Meera Nair lead must exist after server sync");
      assert.equal(meera.id, serverUuid, "Synthetic local ID must promote to server UUID");
      assert.equal(meera.status, "site_visit_done", "Status MUST remain 'site_visit_done' on server and not reset to 'proposal_sent'");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test("9. CRM Lazy Loading: Display Values Only, Single /api/crm Fetch & On-Demand Full Proposal Load", async () => {
    const origFetch = globalThis.fetch;
    const requestedUrls = [];
    const lazyUuid = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
    const lazySerial = "DC/2026-27/PROP-9100";
    try {
      globalThis.fetch = async (url) => {
        const u = String(url);
        requestedUrls.push(u);
        if (u.startsWith("/api/crm")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: [{
                id: lazyUuid,
                customer_name: "Lazy Test Customer",
                mobile_number: "9811223344",
                customer_address: "Kothrud, Pune",
                system_capacity_kw: 5.5,
                estimated_cost: 310000,
                status: "lead",
                proposal_serial_no: lazySerial,
                notes: [],
                created_at: new Date().toISOString(),
              }]
            })
          };
        }
        if (u.startsWith("/api/load-proposals?summary=true")) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              summaryOnly: true,
              data: [{
                id: "srv-9100",
                proposal_serial_no: lazySerial,
                customer_name: "Lazy Test Customer",
                mobile_number: "9811223344",
                system_capacity_kw: 5.5,
                total_cost: 310000,
                created_at: new Date().toISOString(),
                // Intentionally NO state_data on summary response
              }]
            })
          };
        }
        if (u.startsWith(`/api/load-proposals?serial=${encodeURIComponent(lazySerial)}`)) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: [{
                id: "srv-9100",
                proposal_serial_no: lazySerial,
                customer_name: "Lazy Test Customer",
                mobile_number: "9811223344",
                state_data: {
                  formValues: { customerName: "Lazy Test Customer", mobileNumber: "9811223344", monthlyUnits: "480" },
                  input: { customerName: "Lazy Test Customer", mobileNumber: "9811223344", monthlyUnits: 480 },
                  reportDisplay: { proposalSerialNo: lazySerial }
                }
              }],
              item: {
                id: "srv-9100",
                proposal_serial_no: lazySerial,
                customer_name: "Lazy Test Customer",
                mobile_number: "9811223344",
                state_data: {
                  formValues: { customerName: "Lazy Test Customer", mobileNumber: "9811223344", monthlyUnits: "480" },
                  input: { customerName: "Lazy Test Customer", mobileNumber: "9811223344", monthlyUnits: 480 },
                  reportDisplay: { proposalSerialNo: lazySerial }
                }
              }
            })
          };
        }
        return { ok: false, json: async () => ({ success: false }) };
      };

      // Clear local saved proposals so Edit Proposal MUST lazy-load from server
      localStorage.setItem("solar_saved_proposals", JSON.stringify([]));
      await window.renderCrmDashboard();

      const crmCalls = requestedUrls.filter(u => u.startsWith("/api/crm"));
      assert.equal(crmCalls.length, 1, `CRM homescreen must make only 1 /api/crm call, got ${crmCalls.length}`);
      assert.ok(requestedUrls.some(u => u === "/api/load-proposals?summary=true"), "CRM homescreen must request lightweight ?summary=true proposals");
      assert.ok(!requestedUrls.some(u => u === "/api/load-proposals"), "CRM homescreen must NOT fetch full /api/load-proposals with state_data blobs");

      // Clicking Edit Proposal lazily fetches the single full proposal via ?serial=...
      await window.openAndEditLeadProposal(lazyUuid);
      assert.ok(requestedUrls.some(u => u.startsWith(`/api/load-proposals?serial=${encodeURIComponent(lazySerial)}`)), "Edit Proposal must lazily fetch single full proposal by serial");
      assert.equal(document.getElementById("customerName")?.value, "Lazy Test Customer", "Lazy-loaded proposal must populate customer name");
      assert.equal(document.getElementById("monthlyUnits")?.value, "480", "Lazy-loaded proposal must restore full proposal inputs");
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  await t.test("10. CRM Won Lead Payment Status Iframe View (Single & Multi-Flat 30/60/10)", async () => {
    const wonBldgSerial = "DC/2026-27/PROP-9200";
    const wonSingleSerial = "DC/2026-27/PROP-9201";
    const nonWonSerial = "DC/2026-27/PROP-9202";
    const leads = [
      { id: "won-bldg-1", customer_name: "Skyline Society", mobile_number: "9822001122", status: "won", proposal_serial_no: wonBldgSerial, estimated_cost: 300000, notes: [] },
      { id: "won-single-1", customer_name: "Rahul Deshmukh", mobile_number: "9822003344", status: "won", proposal_serial_no: wonSingleSerial, estimated_cost: 200000, notes: [] },
      { id: "lead-open-1", customer_name: "Open Lead", mobile_number: "9822005566", status: "lead", proposal_serial_no: nonWonSerial, estimated_cost: 150000, notes: [] },
    ];
    localStorage.setItem("solar_crm_leads", JSON.stringify(leads));
    localStorage.setItem("solar_saved_proposals", JSON.stringify([
      {
        proposalSerialNo: wonBldgSerial,
        customerName: "Skyline Society",
        totalCost: 300000,
        stateData: {
          buildingData: {
            flatLedger: [
              { flatNo: "101", customerName: "Amit Joshi", grossCost: 100000 },
              { flatNo: "102", customerName: "Sneha Rao", grossCost: 200000 },
            ]
          }
        }
      },
      {
        proposalSerialNo: wonSingleSerial,
        customerName: "Rahul Deshmukh",
        totalCost: 200000,
        stateData: { state: { estimates: { recommended: { totalPreSubsidy: 200000 } } } }
      }
    ]));

    await window.renderCrmDashboard("all", "", "all");
    const tbody = document.getElementById("crmLeadsTableBody");
    const wonBldgRow = tbody.querySelector('tr[data-lead-id="won-bldg-1"]');
    const nonWonRow = tbody.querySelector('tr[data-lead-id="lead-open-1"]');
    assert.ok(wonBldgRow?.querySelector(".crm-payment-status-btn"), "Won lead must show Payments button");
    assert.equal(nonWonRow?.querySelector(".crm-payment-status-btn"), null, "Non-won lead must NOT show Payments button");

    // Multi-flat won lead -> exact 5 columns & exact 30/60/10 math per flat
    await window.openCrmPaymentStatusModal("won-bldg-1");
    const dialog = document.getElementById("crmPaymentStatusDialog");
    const iframe = document.getElementById("crmPaymentStatusIframe");
    assert.ok(dialog && (dialog.open || dialog.hasAttribute("open")), "Payment status dialog must open");
    const srcdoc = iframe.getAttribute("srcdoc") || "";
    assert.ok(srcdoc.includes("<th>FlatNo</th>"));
    assert.ok(srcdoc.includes("<th>CustomerName</th>"));
    assert.ok(srcdoc.includes("<th>Phase 1: 30% Advance</th>"));
    assert.ok(srcdoc.includes("<th>Phase 2: 60% After Installation</th>"));
    assert.ok(srcdoc.includes("<th>Phase 3: 10% After Commissioning</th>"));
    assert.ok(srcdoc.includes('id="exportCsvBtn"') && srcdoc.includes("buildPaymentCsv"), "Payment status iframe must include Export CSV button and CSV builder");
    // Verify the iframe inline <script> parses cleanly with zero syntax errors
    const scriptMatch = srcdoc.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch && scriptMatch[1], "Payment iframe must contain inline script");
    assert.doesNotThrow(() => new Function(scriptMatch[1]), "Payment iframe inline script must have valid JS syntax");
    assert.ok(srcdoc.includes("Amit Joshi") && srcdoc.includes("Sneha Rao"), "Building flats must appear inside payment iframe");

    const bldgRows = window.buildLeadPaymentRows(leads[0], JSON.parse(localStorage.getItem("solar_saved_proposals"))[0]);
    assert.equal(bldgRows.length, 2);
    assert.equal(bldgRows[0].phase1Amount, 30000);
    assert.equal(bldgRows[0].phase2Amount, 60000);
    assert.equal(bldgRows[0].phase3Amount, 10000);
    assert.equal(bldgRows[1].phase1Amount, 60000);
    assert.equal(bldgRows[1].phase2Amount, 120000);
    assert.equal(bldgRows[1].phase3Amount, 20000);

    // Persist status (including custom received amount differing from expected) and verify it reloads in iframe
    window.saveCrmPaymentStatus("won-bldg-1", wonBldgSerial, {
      "flat:101": { phase1: false, phase1Received: 25000, phase2: false, phase2Received: 0, phase3: false, phase3Received: 0 }
    });
    await window.openCrmPaymentStatusModal("won-bldg-1");
    const reloadedSrcdoc = iframe.getAttribute("srcdoc") || "";
    assert.ok(reloadedSrcdoc.includes('"phase1Received":25000'), "Saved custom received amount must reload in iframe");
    assert.ok(reloadedSrcdoc.includes("phase-recv-input"), "Payment iframe must include editable Received ₹ input");
    window.closeCrmPaymentStatusModal();

    // Single-customer won lead row
    const singleRows = window.buildLeadPaymentRows(leads[1], JSON.parse(localStorage.getItem("solar_saved_proposals"))[1]);
    assert.equal(singleRows.length, 1);
    assert.equal(singleRows[0].customerName, "Rahul Deshmukh");
    assert.equal(singleRows[0].phase1Amount, 60000);
    assert.equal(singleRows[0].phase2Amount, 120000);
    assert.equal(singleRows[0].phase3Amount, 20000);

    // Saved multi-building proposal using buildProposalSnapshot() format (buildingFlats + buildingConfig, NO flatLedger)
    const savedSnapshotProp = {
      proposalSerialNo: "DC/2026-27/PROP-9205",
      customerName: "Orchid Heights CHS",
      stateData: {
        proposalMode: "multi_building",
        buildingConfig: { buildingName: "Orchid Heights CHS", roofArea: 1500, panelWp: 550, selectedPanelCategory: "C" },
        buildingFlats: [
          { flatNo: "201", customerName: "Kiran Kulkarni", sanctionedLoad: 4, category: "LT-I", monthlyUnits: 250, monthlyBill: 2800 },
          { flatNo: "202", customerName: "Meena Sharma", sanctionedLoad: 5, category: "LT-I", monthlyUnits: 376, monthlyBill: 4512 },
        ],
      },
    };
    const recomputedRows = window.buildLeadPaymentRows({ id: "won-snap", customer_name: "Orchid Heights CHS", status: "won" }, savedSnapshotProp);
    assert.equal(recomputedRows.length, 2, "Saved buildingFlats proposal must expand into individual flat rows");
    assert.equal(recomputedRows[0].flatNo, "201");
    assert.equal(recomputedRows[0].customerName, "Kiran Kulkarni");
    assert.equal(recomputedRows[0].phase1Amount + recomputedRows[0].phase2Amount + recomputedRows[0].phase3Amount, recomputedRows[0].totalAmount);
    assert.equal(recomputedRows[1].flatNo, "202");
    assert.equal(recomputedRows[1].customerName, "Meena Sharma");
    assert.ok(recomputedRows[1].totalAmount > 0);

    // Multi-meter proposal format (state.meters)
    const multiMeterProp = {
      proposalSerialNo: "DC/2026-27/PROP-9206",
      totalCost: 400000,
      stateData: {
        state: {
          meters: [
            { label: "Flat A-1", monthlyUnits: 100 },
            { label: "Flat A-2", monthlyUnits: 300 },
          ],
          estimates: { recommended: { totalPreSubsidy: 400000 } },
        },
      },
    };
    const meterRows = window.buildLeadPaymentRows({ id: "won-mm", customer_name: "Twin Meter Bungalow", status: "won" }, multiMeterProp);
    assert.equal(meterRows.length, 2, "Multi-meter proposal must expand into individual meter/flat rows");
    assert.equal(meterRows[0].flatNo, "Flat A-1");
    assert.equal(meterRows[0].totalAmount, 100000);
    assert.equal(meterRows[1].flatNo, "Flat A-2");
    assert.equal(meterRows[1].totalAmount, 300000);
  });

  await t.test("11. Home CRM Table Order: Won Leads on Top, Then Active Leads, Then Finished & Lost", async () => {
    const seeded = [
      { id: "ord-lost", customer_name: "Lost Customer", status: "lost", created_at: "2026-12-31T10:00:00Z" },
      { id: "ord-lead", customer_name: "Active New Lead", status: "lead", created_at: "2026-12-31T09:00:00Z" },
      { id: "ord-fin", customer_name: "Finished Customer", status: "finished", created_at: "2026-12-31T11:00:00Z" },
      { id: "ord-prop", customer_name: "Active Proposal", status: "proposal_sent", created_at: "2026-12-31T12:00:00Z" },
      { id: "ord-won-old", customer_name: "Won Earlier", status: "won", created_at: "2026-12-01T08:00:00Z" },
      { id: "ord-won-new", customer_name: "Won Latest", status: "won", created_at: "2026-12-30T08:00:00Z" },
    ];
    localStorage.setItem("solar_crm_leads", JSON.stringify(seeded));
    await window.renderCrmDashboard("all", "", "all");
    const tbody = document.getElementById("crmLeadsTableBody");
    const order = Array.from(tbody.querySelectorAll("tr"))
      .map((tr) => tr.dataset.leadId)
      .filter((id) => id && id.startsWith("ord-"));
    assert.deepEqual(order, [
      "ord-won-new",
      "ord-won-old",
      "ord-prop",
      "ord-lead",
      "ord-fin",
      "ord-lost",
    ]);
  });

  await t.test("12. CRM View Proposal Button Opens PDF Preview Directly", async () => {
    const viewProp = {
      proposalSerialNo: "DC/2026-27/PROP-9300",
      customerName: "Ananya Deshmukh",
      mobileNumber: "9822990011",
      stateData: {
        proposalMode: "single",
        input: {
          customerName: "Ananya Deshmukh",
          customerAddress: "Baner, Pune",
          mobileNumber: "9822990011",
          monthlyUnits: 320,
          monthlyBill: 3500,
          sanctionedLoad: 4,
          roofArea: 500,
          panelType: "dcr",
          panelWp: 550,
          goal: "ongrid",
        },
        formValues: {
          customerName: "Ananya Deshmukh",
          monthlyUnits: 320,
          monthlyBill: 3500,
          sanctionedLoad: 4,
          roofArea: 500,
          panelType: "dcr",
          panelWp: 550,
        },
        reportDisplay: {
          proposalSerialNo: "DC/2026-27/PROP-9300",
          customerAddress: "Baner, Pune",
        },
      },
    };
    const existingProps = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
    localStorage.setItem("solar_saved_proposals", JSON.stringify([viewProp, ...existingProps]));
    const existingLeads = JSON.parse(localStorage.getItem("solar_crm_leads") || "[]");
    localStorage.setItem("solar_crm_leads", JSON.stringify([
      { id: "lead-view-9300", customer_name: "Ananya Deshmukh", mobile_number: "9822990011", status: "won", proposal_serial_no: "DC/2026-27/PROP-9300", created_at: "2026-12-31T12:30:00Z" },
      ...existingLeads,
    ]));

    await window.renderCrmDashboard("all", "", "all");
    const row = document.querySelector('#crmLeadsTableBody tr[data-lead-id="lead-view-9300"]');
    assert.ok(row, "Lead row with proposal must render");
    const viewBtn = row.querySelector(".crm-view-proposal-btn");
    assert.ok(viewBtn, "Lead row with proposal must include View Proposal button");

    await window.viewLeadProposal("lead-view-9300", viewBtn);
    const modal = document.getElementById("pdfSampleViewModal");
    assert.equal(modal.style.display, "flex", "View Proposal must open the PDF sample view modal");
    const pagesHtml = document.getElementById("pdfSampleViewPages").innerHTML;
    assert.ok(pagesHtml.includes("Ananya Deshmukh"), "PDF preview must display the selected customer's proposal");
  });
});
