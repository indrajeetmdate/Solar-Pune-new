import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";

console.log("Starting End-to-End Workspace Integrity & Auto-Calculation Test...");

const htmlContent = fs.readFileSync(path.resolve("index.html"), "utf8");

// Setup JSDOM with HTML and scripts
const dom = new JSDOM(htmlContent, {
  url: "http://localhost:3000/",
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
});

const { window } = dom;
const { document } = window;

// Polyfill canvas & scrollIntoView
window.HTMLCanvasElement.prototype.getContext = function () {
  return {
    clearRect: () => {},
    fillRect: () => {},
    strokeRect: () => {},
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    stroke: () => {},
    fill: () => {},
    arc: () => {},
    rect: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    drawImage: () => {},
    clip: () => {},
    measureText: () => ({ width: 50 }),
    fillText: () => {},
    strokeText: () => {},
    setLineDash: () => {},
    getLineDash: () => [],
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
};

window.Element.prototype.scrollIntoView = function () {};
window.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
  this.setAttribute("open", "");
};
window.HTMLDialogElement.prototype.close = function () {
  this.open = false;
  this.removeAttribute("open");
};

// Polyfill FileReader
window.FileReader = class {
  readAsDataURL(file) {
    setTimeout(() => {
      this.result = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
      if (this.onload) this.onload({ target: this });
    }, 10);
  }
  readAsText(file) {
    this.result = file.textData || "";
    if (this.onload) this.onload({ target: this });
  }
};

// Global mocks
globalThis.window = window;
globalThis.document = document;
globalThis.localStorage = window.localStorage;
globalThis.FileReader = window.FileReader;
globalThis.Image = class {
  constructor() {
    setTimeout(() => {
      this.naturalWidth = 800;
      this.naturalHeight = 600;
      this.width = 800;
      this.height = 600;
      if (this.onload) this.onload();
    }, 10);
  }
  set src(val) {
    this._src = val;
  }
  get src() {
    return this._src;
  }
};

// Load app module
const appModule = await import("../src/app.js");

console.log("Checking Initial Auto-Calculation & Figures on Page Load...");

// Check workspace blur overlay removal
const resultsPanel = document.getElementById("resultsPanel");
assert.ok(resultsPanel, "resultsPanel element must exist");
assert.ok(!resultsPanel.classList.contains("blurred-overlay"), "resultsPanel must NOT have blurred-overlay class on load");

// Check Key Performance Indicator cards
const recommendedCapacity = document.getElementById("recommendedCapacity")?.textContent;
const monthlyGeneration = document.getElementById("monthlyGeneration")?.textContent;
const monthlySavings = document.getElementById("monthlySavings")?.textContent;
const payback = document.getElementById("payback")?.textContent;

console.log("Rendered KPIs on initial load:", {
  recommendedCapacity,
  monthlyGeneration,
  monthlySavings,
  payback,
});

assert.ok(recommendedCapacity && recommendedCapacity.includes("kWp") && !recommendedCapacity.includes("0.0"), "Capacity must be calculated");
assert.ok(monthlyGeneration && monthlyGeneration.includes("units") && !monthlyGeneration.startsWith("0 "), "Monthly generation must be calculated");
assert.ok(monthlySavings && monthlySavings.includes("Rs") && !monthlySavings.includes("Rs 0"), "Monthly savings must be calculated");
assert.ok(payback && payback.includes("yrs"), "Payback must be calculated");

// Check all 15 Required Fields and 2 Additional Important Fields are present on the Left Side Panel
const leftPanel = document.getElementById("sidebarPanel");
assert.ok(leftPanel, "Left sidebar panel must exist");
const requiredFieldIds = [
  "customerName",
  "sanctionedLoad",
  "consumerCategory",
  "connectionPhase",
  "monthlyUnits",
  "monthlyBill",
  "goal",
  "roofArea",
  "panelType",
  "subsidyCategory",
  "paymentMode",
  "panelMake",
  "panelRate",
  "panelWp",
  "billFixedCharges",
  "billEnergyCharges",
  "billElectricityDuty"
];

for (const fId of requiredFieldIds) {
  const el = document.getElementById(fId);
  assert.ok(el, `Required field #${fId} must exist on left side panel`);
  assert.ok(leftPanel.contains(el), `Field #${fId} must be located inside the left side panel`);
}

// Check Left Panel grouping: 1. Required Fields and 2. Not Required Fields
const reqGroup = document.getElementById("requiredFieldsGroup");
const notReqGroup = document.getElementById("notRequiredFieldsGroup");
assert.ok(reqGroup, "#requiredFieldsGroup must exist on left side panel");
assert.ok(notReqGroup, "#notRequiredFieldsGroup must exist on left side panel");
assert.ok(reqGroup.textContent.includes("1. Required Fields"), "Required fields group must be clearly titled '1. Required Fields'");
assert.ok(notReqGroup.textContent.includes("2. Not Required Fields"), "Not required fields group must be clearly titled '2. Not Required Fields'");
assert.ok(reqGroup.contains(document.getElementById("customerName")), "Customer name must be in Required Fields group");
assert.ok(reqGroup.contains(document.getElementById("paymentMode")), "Payment Mode must be in Required Fields group");
assert.ok(notReqGroup.contains(document.getElementById("capacityOverride")), "Solar capacity override must be in Not Required Fields group");
assert.ok(notReqGroup.contains(document.getElementById("inverterOverride")), "Inverter capacity override must be in Not Required Fields group");

// Check loan default values
assert.equal(document.getElementById("loanInterestRate")?.value, "7", "Bank interest default must be 7%");
assert.equal(document.getElementById("loanDownPaymentPct")?.value, "10", "Upfront customer payment default must be 10%");

// Test Loan Upfront Payment Percentage changes reflect dynamically in Option B
const paymentModeSelect = document.getElementById("paymentMode");
const loanDownPaymentPctInput = document.getElementById("loanDownPaymentPct");
const loanBreakdownContainer = document.getElementById("financingBreakdownContent");

// Switch to Loan Mode
paymentModeSelect.value = "loan";
paymentModeSelect.dispatchEvent(new window.Event("change", { bubbles: true }));

// Check default margin rate
assert.equal(document.getElementById("marginRate")?.value, "25", "Default Margin (%) must be 25%");

// Test 20% down payment
loanDownPaymentPctInput.value = "20";
loanDownPaymentPctInput.dispatchEvent(new window.Event("input", { bubbles: true }));
const loanHtml20 = loanBreakdownContainer.innerHTML;
const expectedDp20 = Math.round((window.appState.estimates?.recommended?.netCost || 0) * 0.2).toLocaleString("en-IN");
assert.ok(loanHtml20.includes("(20%)"), "Option B table must show (20%) for Upfront Customer Payment");
assert.ok(loanHtml20.includes(expectedDp20), `Option B table must reflect calculated 20% down payment amount (Rs ${expectedDp20})`);

// Test 0% down payment (Zero Down Payment)
loanDownPaymentPctInput.value = "0";
loanDownPaymentPctInput.dispatchEvent(new window.Event("input", { bubbles: true }));
const loanHtml0 = loanBreakdownContainer.innerHTML;
assert.ok(loanHtml0.includes("(0%)"), "Option B table must show (0%) for Upfront Customer Payment");
assert.ok(loanHtml0.includes("Rs 0") || loanHtml0.includes("₹0"), "Option B table must show 0 down payment when 0% is selected");

// Reset back to 10%
loanDownPaymentPctInput.value = "10";
loanDownPaymentPctInput.dispatchEvent(new window.Event("input", { bubbles: true }));
paymentModeSelect.value = "upfront";
paymentModeSelect.dispatchEvent(new window.Event("change", { bubbles: true }));

// Check 2 Additional Important Fields (Solar Capacity and Inverter Capacity)
const capOverride = document.getElementById("capacityOverride");
const invOverride = document.getElementById("inverterOverride");
assert.ok(capOverride && leftPanel.contains(capOverride), "Solar capacity (capacityOverride) field must exist in left panel");
assert.ok(invOverride && leftPanel.contains(invOverride), "Inverter capacity (inverterOverride) field must exist in left panel");

// Check Product Warranty & Details earthing rod dimension in DOM
const warrantyTableHtml = document.getElementById("workspaceTabPaneProposal")?.innerHTML || document.body.innerHTML;
assert.ok(warrantyTableHtml.includes("16 MM EARTHING ALU. CONDUCTOR ROD"), "Earthing rod must specify 16 MM");
assert.ok(warrantyTableHtml.includes("14 MM × 1 MTR COPPER ROD"), "Earthing rod must specify 14 MM");
assert.ok(!warrantyTableHtml.includes("16 SQ MM EARTHING"), "Earthing rod must NOT specify 16 SQ MM");
assert.ok(!warrantyTableHtml.includes("14 SQ MM × 1 MTR"), "Earthing rod must NOT specify 14 SQ MM");
console.log("✓ All 15 Required fields, 2 additional capacity controls, and 16mm/14mm earthing rod spec verified!");

// Check Workspace Tabs exist and can switch
const tabs = ["cad", "sizing", "financials", "loan", "proposal", "guide"];
for (const tabId of tabs) {
  const btn = document.querySelector(`.workspace-tab-btn[data-tab="${tabId}"]`);
  assert.ok(btn, `Tab button for ${tabId} must exist`);
  btn.click();
  const activePane = document.querySelector(`.workspace-tab-pane.active`);
  assert.equal(activePane?.dataset.pane, tabId, `Active tab pane must match ${tabId}`);
}
console.log("✓ All 6 Workspace Tabs switch smoothly and are active!");

// Check Sizing & Compare pane has option rows
const compRows = document.getElementById("comparisonRows")?.children;
assert.ok(compRows && compRows.length >= 3, "Comparison table must contain system option rows");

// Check Financials cost breakup has items
const costBreakupEl = document.getElementById("costBreakup");
const costBreakup = costBreakupEl?.children;
assert.ok(costBreakup && costBreakup.length >= 4, "Cost breakup container must contain Scope & cost summary items");
assert.ok(costBreakupEl.textContent.includes("Total System Cost") && costBreakupEl.textContent.includes("Net customer cost"), "Cost breakup must show Total System Cost and Net customer cost");

// Check MSEB Proposal Side-by-Side Tables
const currentBillHtml = document.getElementById("msebCurrentBillContainer")?.innerHTML;
const postSolarBillHtml = document.getElementById("msebPostSolarBillContainer")?.innerHTML;

assert.ok(currentBillHtml && currentBillHtml.includes("Fixed Charges"), "Current Bill table must include Fixed Charges");
assert.ok(currentBillHtml && currentBillHtml.includes("Energy Charges"), "Current Bill table must include Energy Charges");
assert.ok(currentBillHtml && currentBillHtml.includes("Net Bill Payable"), "Current Bill table must include Net Bill Payable");

assert.ok(postSolarBillHtml && postSolarBillHtml.includes("Solar Generation"), "Post-solar Bill table must include Solar Generation");
assert.ok(postSolarBillHtml && postSolarBillHtml.includes("Net Monthly Savings"), "Post-solar Bill table must include Net Monthly Savings");
console.log("✓ MSEB Side-by-Side bill comparison tables populated with accurate data!");

// Check Internal Mode Master Password Dialog
const internalBtn = document.getElementById("internalModeButton");
assert.ok(internalBtn, "Internal mode button must exist");
internalBtn.click();
const pwdDialog = document.getElementById("passwordDialog");
assert.ok(pwdDialog.open, "Password dialog must be opened after clicking Internal mode button");

// Test rejecting deprecated 'solar2026' password
document.getElementById("internalPassword").value = "solar2026";
await window.unlockInternal();
assert.ok(pwdDialog.open, "Password dialog must remain open when using invalid password 'solar2026'");

// Unlock with valid user account credentials
document.getElementById("internalUsername").value = "indrajeet.date@cnergy.co.in";
document.getElementById("internalPassword").value = "thisisbusiness";
await window.unlockInternal();
assert.ok(!pwdDialog.open, "Password dialog must close after successful unlock");
assert.ok(document.getElementById("internalModeButton").classList.contains("active"), "Internal mode button must be active");
console.log("✓ Internal Mode Password Dialog rejects 'solar2026' and unlocks successfully with valid credentials!");

// Check Save, Load & Edit Older Saved Data
console.log("Testing Save, Load & Edit Older Saved Proposal...");
document.getElementById("customerName").value = "Sunil Patil";
document.getElementById("monthlyUnits").value = "550";
document.getElementById("monthlyBill").value = "6400";
document.getElementById("roofArea").value = "800";

// Save proposal
await window.saveProposalData();

const savedListRaw = window.localStorage.getItem("solar_saved_proposals");
assert.ok(savedListRaw, "Proposal must be saved to localStorage");
const savedList = JSON.parse(savedListRaw);
assert.equal(savedList[0].customerName, "Sunil Patil", "Saved proposal customer name must match");

// Reset to a different state
document.getElementById("customerName").value = "Other Person";
document.getElementById("monthlyUnits").value = "200";

// Load the proposal back
window.loadProposalState(savedList[0]);

assert.equal(document.getElementById("customerName").value, "Sunil Patil", "Loaded customer name must be Sunil Patil");
assert.equal(document.getElementById("monthlyUnits").value, "550", "Loaded units must be 550");

// Verify Left-Hand Side Project Inputs section remains visible and editable
const contactSec = document.getElementById("catSectionContact");
assert.ok(contactSec, "Project Inputs section (#catSectionContact) must exist");
assert.notEqual(contactSec.style.display, "none", "Project Inputs section must NOT be hidden ('display: none') after loading saved proposal");
assert.ok(contactSec.classList.contains("active"), "Project Inputs section must have .active class");
const sBody = document.getElementById("sidebarBody");
assert.ok(sBody && sBody.style.display !== "none", "Sidebar body must be visible after loading proposal");
assert.equal(document.getElementById("customerName").disabled, false, "Customer name input must be editable");
assert.equal(document.getElementById("monthlyUnits").disabled, false, "Monthly units input must be editable");

// Test alias 'project' via switchSidebarCategory keeps Project Inputs active
window.switchSidebarCategory?.("project");
assert.notEqual(contactSec.style.display, "none", "Project Inputs section must remain visible with 'project' category alias");
assert.ok(contactSec.classList.contains("active"), "Project Inputs section must remain active with 'project' category alias");

console.log("✓ Loading older saved data restores all fields, keeps Project Inputs visible, and triggers clean re-calculation!");

// Check Rooftop CAD Aerial Image Panning
console.log("Testing Rooftop CAD Aerial Image Panning...");
const { getActiveRooftopCAD } = await import("../src/panelDiagram.js");
const cad = getActiveRooftopCAD();
assert.ok(cad, "Active Rooftop CAD instance must exist");

// Load custom image
cad.loadCustomImage("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
await new Promise((r) => setTimeout(r, 50));
assert.ok(cad.image.isLoaded, "CAD image must be loaded");
assert.equal(cad.image.locked, false, "CAD image must be UNLOCKED by default so user can immediately pan");

// Pan image
cad.panImage(50, -30);
assert.equal(cad.image.x, 50, "CAD image X pan must be 50");
assert.equal(cad.image.y, -30, "CAD image Y pan must be -30");
console.log("✓ CAD Aerial roof image is panable inside base roof margins!");

// Verify Streamlined Rooftop CAD Toolbar Text Buttons & Compact Layers Pane
console.log("Testing Streamlined Rooftop CAD Toolbar Text Buttons & Compact Layers Pane...");
const uploadBtn = document.getElementById("cadUploadImageBtn");
assert.ok(uploadBtn, "Upload image button must exist");
assert.ok(uploadBtn.textContent.includes("Upload Image"), "Upload button must have text 'Upload Image'");

const undoBtn = document.getElementById("cadUndoBtn");
assert.ok(undoBtn, "Undo button must exist");
assert.ok(undoBtn.textContent.includes("Undo"), "Undo button must contain text 'Undo'");
assert.ok(undoBtn.title.includes("Ctrl+X"), "Undo button tooltip should mention Ctrl+X");

const redoBtn = document.getElementById("cadRedoBtn");
assert.ok(redoBtn, "Redo button must exist");
assert.ok(redoBtn.textContent.includes("Redo"), "Redo button must contain text 'Redo'");
assert.ok(redoBtn.title.includes("Ctrl+Y"), "Redo button tooltip should mention Ctrl+Y");

// Test undo / redo button interactions
assert.equal(undoBtn.disabled, true, "Undo button should initially be disabled");
assert.equal(redoBtn.disabled, true, "Redo button should initially be disabled");
cad.placePanel();
assert.equal(undoBtn.disabled, false, "Undo button should become enabled after placing panel");
assert.equal(redoBtn.disabled, true, "Redo button should remain disabled after new action");
undoBtn.click();
assert.equal(undoBtn.disabled, true, "Undo button should be disabled after undoing the single action");
assert.equal(redoBtn.disabled, false, "Redo button should become enabled after undo");
redoBtn.click();
assert.equal(undoBtn.disabled, false, "Undo button should be enabled after redo");
assert.equal(redoBtn.disabled, true, "Redo button should be disabled at head of history");

const selectBtn = document.getElementById("cadToolSelectBtn");
assert.ok(selectBtn, "Select tool button must exist");
assert.ok(selectBtn.textContent.includes("Select"), "Select tool button must have text");

const cutoutBtn = document.getElementById("cadToolSubtractBtn");
assert.ok(cutoutBtn, "Cutout button must exist");
assert.ok(cutoutBtn.textContent.includes("Cutout"), "Cutout button must have text 'Cutout'");

const shapeRectBtn = document.getElementById("cadShapeRectBtn");
assert.ok(shapeRectBtn && shapeRectBtn.textContent.includes("Rect"), "Rect shape button must have text 'Rect'");

const shapeCircleBtn = document.getElementById("cadShapeCircleBtn");
assert.ok(shapeCircleBtn && shapeCircleBtn.textContent.includes("Circle"), "Circle shape button must have text 'Circle'");

const shapeLBtn = document.getElementById("cadShapeLBtn");
assert.ok(shapeLBtn && shapeLBtn.textContent.includes("L-Shape"), "L-Shape button must have text 'L-Shape'");

const walkwayBtn = document.getElementById("cadToolPathwayBtn");
assert.ok(walkwayBtn && walkwayBtn.textContent.includes("Walkway"), "Walkway button must have text 'Walkway'");

const autoPlaceBtn = document.getElementById("cadAutoPlaceBtn");
assert.ok(autoPlaceBtn && autoPlaceBtn.textContent.includes("Autofill"), "Autofill button must have text 'Autofill'");

const resetPanelsBtn = document.getElementById("cadClearPanelsBtn");
assert.ok(resetPanelsBtn && resetPanelsBtn.textContent.includes("Reset"), "Reset panels button must have text 'Reset'");

const deleteSelectedBtn = document.getElementById("cadDeleteSelectedBtn");
assert.ok(deleteSelectedBtn && deleteSelectedBtn.textContent.includes("Delete Selected"), "Delete Selected button must have text 'Delete Selected'");

// Test More Tools Drawer toggle
const moreToolsBtn = document.getElementById("cadToggleMoreToolsBtn");
const moreToolsDrawer = document.getElementById("cadMoreToolsDrawer");
assert.ok(moreToolsBtn, "More Tools toggle button must exist");
assert.ok(moreToolsDrawer, "More Tools drawer must exist");
assert.equal(moreToolsDrawer.style.display, "none", "More tools drawer should initially be hidden");
moreToolsBtn.click();
assert.equal(moreToolsDrawer.style.display, "flex", "More tools drawer should open on click");
moreToolsBtn.click();
assert.equal(moreToolsDrawer.style.display, "none", "More tools drawer should close on second click");

// Check Layers Panel
const layersPanel = document.getElementById("cadLayersPanel");
assert.ok(layersPanel, "Layers panel must exist");
const layersHeader = layersPanel.querySelector(".cad-layers-header");
assert.ok(layersHeader, "Layers header must exist");
console.log("✓ Streamlined Rooftop CAD Toolbar and Compact Layers Pane verified!");

// Verify PDF Sample View & Editable Text with Password "editprop"
console.log("Testing PDF Sample View & Editable Text with Password 'editprop'...");
const openSampleBtn = document.getElementById("openSampleViewBtn");
assert.ok(openSampleBtn, "View Sample PDF & Edit Text button must exist");

const sampleModal = document.getElementById("pdfSampleViewModal");
const samplePagesContainer = document.getElementById("pdfSampleViewPages");
assert.ok(sampleModal, "PDF Sample View modal must exist");
assert.ok(samplePagesContainer, "PDF Sample View pages container must exist");

// Open Sample View
openSampleBtn.click();
assert.equal(sampleModal.style.display, "flex", "PDF Sample View modal must be opened");

// Verify that all core pages and sections are rendered
const sampleContent = samplePagesContainer.textContent;
assert.ok(sampleContent.includes("Turnkey Solar PV Installation Proposal"), "Must include main proposal title");
assert.ok(sampleContent.includes("1. System Design Considerations & Capacity Summary"), "Must include Section 1");
assert.ok(sampleContent.includes("Current MSEDCL Bill (Before Solar)"), "Must include Current Bill Before Solar table");
assert.ok(sampleContent.includes("With Rooftop Solar (After Solar)"), "Must include After Solar table");
assert.ok(sampleContent.includes("16 MM EARTHING ALU. CONDUCTOR ROD; 14 MM × 1 MTR COPPER ROD"), "Must include 16 MM & 14 MM earthing spec");
assert.ok(sampleContent.includes("Terms and Conditions for Manufacturer's Warranty"), "Must include Manufacturer's Warranty Terms");
assert.ok(sampleContent.includes("Scope of Work"), "Must include Scope of Work");

// Verify that initially elements are read-only (not contenteditable)
const firstHeading = samplePagesContainer.querySelector(".pdf-section-title");
assert.ok(firstHeading, "Section title must exist");
assert.notEqual(firstHeading.getAttribute("contenteditable"), "true", "Text should initially be locked and not editable");

// Test Unlock with WRONG password
const unlockBtn = document.getElementById("sampleViewUnlockEditBtn");
const pwdInput = document.getElementById("sampleViewPasswordInput");
const confirmPwdBtn = document.getElementById("sampleViewConfirmUnlockBtn");
const pwdError = document.getElementById("sampleViewPasswordError");

unlockBtn.click();
pwdInput.value = "wrongpassword";
confirmPwdBtn.click();
assert.equal(pwdError.style.display, "block", "Password error must be displayed for invalid password");
assert.notEqual(firstHeading.getAttribute("contenteditable"), "true", "Elements must not be editable after wrong password");

// Test Unlock with CORRECT password "editprop"
pwdInput.value = "editprop";
confirmPwdBtn.click();
assert.equal(pwdError.style.display, "none", "Password error should be hidden on correct password");
assert.equal(firstHeading.getAttribute("contenteditable"), "true", "All section headings must now be contenteditable='true'");

// Verify that table cells, paragraphs, and values are also editable
const sampleCell = samplePagesContainer.querySelector(".pdf-table td");
assert.ok(sampleCell, "Table cell must exist");
assert.equal(sampleCell.getAttribute("contenteditable"), "true", "Table cell must be contenteditable='true'");

const sampleParagraph = samplePagesContainer.querySelector(".pdf-paragraph");
assert.ok(sampleParagraph, "Paragraph must exist");
assert.equal(sampleParagraph.getAttribute("contenteditable"), "true", "Paragraph must be contenteditable='true'");

// Make manual edit to a text element and verify persistence
const originalTitle = firstHeading.textContent;
firstHeading.textContent = "1. Customized Special Solar System Design Plan";
assert.equal(firstHeading.textContent, "1. Customized Special Solar System Design Plan", "Manual edit must be applied to DOM");

// Lock edits
unlockBtn.click(); // Clicking again locks text
assert.notEqual(firstHeading.getAttribute("contenteditable"), "true", "Heading must no longer be editable after locking");
assert.equal(firstHeading.textContent, "1. Customized Special Solar System Design Plan", "Edited text must be preserved after locking!");

// Test Print invocation (gated behind Pre-Download Quality Check confirmation dialog)
let printCalled = false;
window.print = () => { printCalled = true; };
const printBtn = document.getElementById("sampleViewPrintBtn");
assert.ok(printBtn, "Print to PDF button must exist");
printBtn.click();
assert.equal(printCalled, false, "Print to PDF must NOT fire before user confirms quality check");
const qCbPrint = document.getElementById("pdfQualityConfirmCheckbox");
const qConfirmPrintBtn = document.getElementById("pdfQualityConfirmDownloadBtn");
qCbPrint.checked = true;
qCbPrint.dispatchEvent(new window.Event("change", { bubbles: true }));
qConfirmPrintBtn.click();
assert.ok(printCalled, "Print to PDF must invoke window.print() after quality check confirmation");

// Close Sample View modal
const closeBtn = document.getElementById("closeSampleViewModalBtn");
assert.ok(closeBtn, "Close Sample View button must exist");
closeBtn.click();
assert.equal(sampleModal.style.display, "none", "Sample View modal must close");

console.log("✓ PDF Sample View and Edit Mode with password 'editprop' verified successfully!");

// =========================================================================
// TEST SUITE: MULTI-CUSTOMER BUILDING SOLAR PROPOSAL STUDIO
// =========================================================================
console.log("\nTesting Multi-Customer Building Solar Proposal Studio...");

// 1. Verify Mode Switcher buttons exist
const modeSingleBtn = document.getElementById("modeSingleBtn");
const modeMultiBuildingBtn = document.getElementById("modeMultiBuildingBtn");
assert.ok(modeSingleBtn, "Single customer mode button must exist");
assert.ok(modeMultiBuildingBtn, "Multi-customer building mode button must exist");

// 2. Switch to Multi-Customer Building mode
modeMultiBuildingBtn.click();
assert.equal(window.appState.proposalMode, "multi_building", "Proposal mode must be 'multi_building'");
assert.ok(modeMultiBuildingBtn.classList.contains("active"), "Multi-building mode button must be active");
assert.ok(!modeSingleBtn.classList.contains("active"), "Single customer mode button must NOT be active");

const bldgTabBtn = document.getElementById("workspaceTabBuildingBtn");
assert.ok(bldgTabBtn, "Building Studio tab button must exist");
assert.notEqual(bldgTabBtn.style.display, "none", "Building Studio tab button must be visible");

const activePane = document.querySelector(".workspace-tab-pane.active");
assert.equal(activePane?.dataset.pane, "building", "Active pane must switch to 'building'");

// 3. Verify Building Studio UI & Initial Seeded Flats
const bldgFlatsTbody = document.getElementById("buildingFlatsTableBody");
assert.ok(bldgFlatsTbody, "Building flats table body must exist");
assert.equal(bldgFlatsTbody.children.length, 4, "Initial seeded flats table must contain 4 flats");

const kpiFlats = document.getElementById("bldgKpiFlats")?.textContent;
assert.ok(kpiFlats && kpiFlats.includes("4 Flats"), `KPI flats must indicate 4 flats, got: ${kpiFlats}`);

// 4. Test Adding a Flat and Auto-Increment Flat Number
const addFlatBtn = document.getElementById("addFlatBtn");
assert.ok(addFlatBtn, "Add flat button must exist");
addFlatBtn.click();

assert.equal(window.appState.buildingFlats.length, 5, "Building flats count must increase to 5");
assert.equal(bldgFlatsTbody.children.length, 5, "Table rows must update to 5");
const newRowFlatNo = bldgFlatsTbody.querySelector('tr[data-flat-idx="4"] input[data-field="flatNo"]')?.value;
assert.equal(newRowFlatNo, "203", `New flat number must auto-increment to 203, got: ${newRowFlatNo}`);

// 5. Test 'Same as above' Row Clone
const firstCloneBtn = bldgFlatsTbody.querySelector('tr[data-flat-idx="0"] .btn-flat-clone');
assert.ok(firstCloneBtn, "Clone button must exist on row 0");
firstCloneBtn.click();
assert.equal(window.appState.buildingFlats.length, 6, "Flats count must increase to 6 after cloning");

// 5b. Test CSV/TSV File Upload via importCsvInput with User's Exact Data
const userActualCsv = `FlatNo\tCustomerName\tSanctionLoadKw\tCategory\tPhase\tMonthlyUnits\tMonthlyBill\tPaymentMode\tLoanDownPaymentPct\tLoanInterestRate
101\tAjay kulkarni\t5\tLT-I\t3-phase\t93\t1023\twithout_loan\t10\t7
102\tRuchi Bhindwale\t5\tLT-I\t3-phase\t153\t1836\twithout_loan\t10\t7
103\tAjay Uke\t4\tLT-I\t1-phase\t91\t910\twithout_loan\t10\t7
201\tAshok Mahajan\t5\tLT-I\t3-phase\t92\t1104\twithout_loan\t10\t7
202\tShriniwas Badrayani\t5\tLT-I\t3-phase\t376\t4512\twithout_loan\t10\t7
203\tSudhir Aptekar\t4\tLT-I\t1-phase\t194\t2134\twithout_loan\t10\t7
301\tShrirang Jamadagani\t5\tLT-I\t3-phase\t240\t2640\twithout_loan\t10\t7
302\tSanjeevani Toley\t5\tLT-I\t3-phase\t195\t2340\twithout_loan\t10\t7`;

const importInput = document.getElementById("importCsvInput");
assert.ok(importInput, "importCsvInput must exist");
let alertMessage = "";
window.alert = (msg) => { alertMessage = msg; };
globalThis.alert = window.alert;

Object.defineProperty(importInput, "files", {
  value: [{ textData: userActualCsv, name: "actual_customers.csv" }],
  configurable: true,
});
importInput.dispatchEvent(new window.Event("change"));

assert.equal(window.appState.buildingFlats.length, 8, "Must import all 8 flats from user TSV");
assert.equal(window.appState.buildingFlats[0].customerName, "Ajay kulkarni");
assert.equal(window.appState.buildingFlats[0].paymentMode, "upfront");
assert.equal(window.appState.buildingFlats[0].loanMode, false);
assert.equal(window.appState.buildingFlats[4].monthlyUnits, 376);
assert.ok(alertMessage.includes("Successfully imported 8 flats"), `Must show success alert, got: ${alertMessage}`);

// Verify compulsory base roof dimensions modal upon CSV import
{
  const csvModal = document.getElementById("csvRoofAreaModal");
  assert.ok(csvModal, "CSV Roof Area Modal must exist in DOM");
  assert.equal(csvModal.style.display, "flex", "CSV Roof Area Modal must be displayed after CSV import");

  const lenInput = document.getElementById("csvRoofLengthInput");
  const brInput = document.getElementById("csvRoofBreadthInput");
  const csvAreaInput = document.getElementById("csvRoofAreaInput");

  assert.ok(lenInput, "Roof Length input must exist in CSV import modal");
  assert.ok(brInput, "Roof Breadth input must exist in CSV import modal");
  assert.ok(Number(lenInput.value) > 0, "Recommended roof length must be prefilled");
  assert.ok(Number(brInput.value) > 0, "Recommended roof breadth must be prefilled");
  assert.ok(Number(csvAreaInput.value) >= 800, "Recommended minimum roof area must be calculated and prefilled");

  // Test custom base roof dimensions (70 ft Length × 35 ft Breadth = 2,450 sq ft)
  lenInput.value = "70";
  brInput.value = "35";
  lenInput.oninput();
  assert.equal(csvAreaInput.value, "2450", "Calculated area must update to 2450 sq ft");
  const areaText = document.getElementById("csvModalCalculatedAreaText");
  assert.ok(areaText.textContent.includes("2,450"), "Area display text must show 2,450 sq. ft.");

  // Confirm dimensions
  const confirmBtn = document.getElementById("csvRoofAreaConfirmBtn");
  assert.ok(confirmBtn, "Confirm Roof Area button must exist");
  confirmBtn.click();
  assert.equal(csvModal.style.display, "none", "CSV Roof Area Modal must close on confirmation");
  assert.equal(window.appState.buildingConfig.roofLength, 70, "Building config roof length must be updated to 70 ft");
  assert.equal(window.appState.buildingConfig.roofBreadth, 35, "Building config roof breadth must be updated to 35 ft");
  assert.equal(window.appState.buildingConfig.roofArea, 2450, "Building config roof area must be updated to 2450 sq ft");

  // Verify CAD loaded panels and all panels have strictly uniform, fixed physical dimensions
  const cadInst = getActiveRooftopCAD();
  assert.equal(cadInst.roofLengthFt, 70, "CAD roof length in ft must match confirmed length");
  assert.equal(cadInst.roofBreadthFt, 35, "CAD roof breadth in ft must match confirmed breadth");
  assert.ok(cadInst.panels.length > 0, "Rooftop CAD must have panels allocated for the building");
  const basePanelW = cadInst.panels[0].w;
  const basePanelH = cadInst.panels[0].h;
  for (let pi = 0; pi < cadInst.panels.length; pi++) {
    const p = cadInst.panels[pi];
    assert.equal(p.w, basePanelW, `Panel #${pi + 1} width must match uniform base panel width`);
    assert.equal(p.h, basePanelH, `Panel #${pi + 1} height must match uniform base panel height`);
  }

  // Verify Aerial Image Scaling with respect to Base Roof
  assert.ok(cadInst.image.isLoaded, "Aerial image must be loaded");
  cadInst.fitImageToRoof("width");
  const expectedWidthScale = cadInst.roofW / cadInst.image.origWidth;
  assert.ok(Math.abs(cadInst.image.scale - expectedWidthScale) < 0.01, "fitImageToRoof('width') must scale image width to roof width");

  cadInst.fitImageToRoof("height");
  const expectedHeightScale = cadInst.roofH / cadInst.image.origHeight;
  assert.ok(Math.abs(cadInst.image.scale - expectedHeightScale) < 0.01, "fitImageToRoof('height') must scale image height to roof height");

  cadInst.scaleImageToPercentOfRoof(120);
  assert.equal(cadInst.getImageScaleToRoofPercent(), 120, "scaleImageToPercentOfRoof(120) must set scale to 120%");

  cadInst.setImagePhysicalWidthFt(65);
  const pDims = cadInst.getImagePhysicalDimensionsFt();
  assert.equal(pDims.widthFt, 65, "Physical width of image must be set to 65 ft");

  // Test inspector buttons for aerial image
  cadInst.selectItem("image", { id: "roof_image", type: "image" });
  const fitWidthBtn = document.getElementById("inspectorFitWidthBtn");
  assert.ok(fitWidthBtn, "Inspector fit width button must exist");
  fitWidthBtn.click();
  assert.ok(Math.abs(cadInst.image.scale - expectedWidthScale) < 0.01, "Inspector fit width button must execute fitImageToRoof('width')");
}

// 6. Test Bulk Data Entry: Load at least 30 Flats (Verifying 30+ entries per page requirement)
const bulk30Flats = [];
for (let i = 1; i <= 32; i++) {
  const flatNum = 100 + i;
  bulk30Flats.push({
    id: `flat-bulk-${i}`,
    flatNo: String(flatNum),
    customerName: `Flat Resident ${flatNum}`,
    sanctionedLoad: 4.0,
    category: "LT-I",
    phase: "1-phase",
    monthlyUnits: 300 + (i * 10),
    monthlyBill: 3500 + (i * 120),
    loanMode: (i % 2 === 0)
  });
}
window.appState.buildingFlats = bulk30Flats;
window.updateBuildingStudio();

assert.equal(bldgFlatsTbody.children.length, 32, "Building flats table must render all 32 entries");
const footFlats = document.getElementById("footFlatsCount")?.textContent;
assert.equal(footFlats, "32", "Table footer must show 32 flats");

// 7. Test Sizing & Subsidy Calculations on Building Ledger
const ledger = window.appState.buildingData;
assert.ok(ledger, "Building ledger calculation result must exist");
assert.equal(ledger.flatLedger.length, 32, "Flat ledger must contain 32 entries");
assert.ok(ledger.summary.totalBuildingCapacityKw > 0, "Total capacity must be greater than 0");
assert.ok(ledger.summary.totalSubsidy > 0, "Total subsidy must be calculated");

// Verify individual flat subsidies adhere to pro-rata slabs (0-2 kWp @ 30k/kW, >2-3 kWp @ 18k/kW, cap 78k)
ledger.flatLedger.forEach(f => {
  const sub = f.subsidy;
  const kw = f.allocatedKw;
  if (kw >= 3.0) {
    assert.equal(sub, 78000);
  } else if (kw > 2.0) {
    assert.equal(sub, Math.round(60000 + (kw - 2.0) * 18000));
  } else if (kw > 0) {
    assert.equal(sub, Math.round(kw * 30000));
  } else {
    assert.equal(sub, 0);
  }
});

// 8. Test CAD Demarcation & Cross-Workspace Tab Synchronization with Building Data
const bldgCad = window.cad;
if (bldgCad && typeof bldgCad.assignPanelsToFlats === "function") {
  bldgCad.assignPanelsToFlats(ledger.flatLedger);
  const firstPanel = bldgCad.panels[0];
  if (firstPanel) {
    assert.ok(firstPanel.flatColor, "CAD panel must have assigned flatColor border");
    assert.ok(firstPanel.flatLabel, "CAD panel must have assigned flatLabel text");
  }
}

// Verify Cross-Workspace Tab Synchronization:
// 1. Sidebar Inputs sync to building
const custNameInput = document.getElementById("customerName")?.value;
assert.ok(custNameInput && custNameInput.includes("Shivaji Heights"), `Sidebar customerName must sync with building name, got: ${custNameInput}`);
const mUnitsInput = Number(document.getElementById("monthlyUnits")?.value);
assert.equal(mUnitsInput, ledger.summary.totalMonthlyUnits, `Sidebar monthlyUnits must sync with building total units (${ledger.summary.totalMonthlyUnits}), got: ${mUnitsInput}`);

// 2. Sizing & Compare Pane metrics sync
const recCap = document.getElementById("recommendedCapacity")?.textContent;
assert.ok(recCap && recCap.includes(ledger.summary.totalBuildingCapacityKw.toFixed(1)), `Recommended capacity must show building capacity, got: ${recCap}`);
const recTitle = document.getElementById("recommendationTitle")?.textContent;
assert.ok(recTitle && recTitle.includes("Flats Combined"), `Recommendation title must indicate combined flats, got: ${recTitle}`);

// 3. Financials & Savings Pane metrics sync
const finGross = document.getElementById("financialTotalCost")?.textContent;
assert.ok(finGross && (finGross.includes("Rs") || finGross.includes("₹")), `Financials gross cost must be formatted in currency, got: ${finGross}`);
const multiSubCard = document.getElementById("financialMultiSubsidyCard");
assert.equal(multiSubCard?.style.display, "block", "Multi-Meter Financial Subsidy Card must be visible in building mode");

// 4. Loan & EMI Pane sync
const finContent = document.getElementById("financingBreakdownContent")?.innerHTML;
assert.ok(finContent && finContent.includes("Resident Financing Mode Breakdown"), "Loan pane must include Resident Financing Mode Breakdown");

// 5. Proposal & Export Preview Card sync
const propToName = document.getElementById("proposalToCustomerName")?.textContent;
assert.ok(propToName && propToName.includes("Shivaji Heights"), `Proposal Prepared For name must sync with building name, got: ${propToName}`);

// 6. Tech Guide Pane sync
const guideSection = document.getElementById("multiBuildingGuideSection");
assert.ok(guideSection, "Tech Guide must contain Category B Multi-Customer Building Solar guide section");

// 9. Test Building Proposal Generation & Sample View
const openPdfBtn = document.getElementById("openSampleViewBtn");
assert.ok(openPdfBtn, "Open sample view button must exist");

// Check default proposal output: checkbox 'Include Full Individual Resident Sheets' is unchecked by default
const includeIndivCheckbox = document.getElementById("includeIndividualSheets");
assert.ok(includeIndivCheckbox, "Include individual sheets checkbox must exist");
assert.equal(includeIndivCheckbox.checked, false, "Include individual sheets must be unchecked by default (combined ledger default)");

// Open Building Proposal in Sample View
openPdfBtn.click();
assert.equal(sampleModal.style.display, "flex", "Sample View modal must open for building proposal");

// Verify Combined Ledger proposal pages (Page 1 = Executive Summary, Page 2 = CAD Blueprint, Page 3 = Master Ledger, Page 4 = Warranty & Terms, Page 5 = Terms Contd.)
const samplePages = samplePagesContainer.querySelectorAll(".pdf-sample-page");
assert.equal(samplePages.length, 5, "Default building proposal output must be 5 pages (Combined Ledger + Warranty & Terms)");

const page1Text = samplePages[0].textContent;
assert.ok(page1Text.includes("Building Executive Summary"), "Page 1 must contain Building Executive Summary");
assert.ok(page1Text.includes("Shivaji Heights"), "Page 1 must contain Building Name");

const page2Text = samplePages[1].textContent;
assert.ok(page2Text.includes("Shared Rooftop Layout & Demarcated Flat Panel Allocation"), "Page 2 must contain CAD Demarcation title");

const page3Text = samplePages[2].textContent;
assert.ok(page3Text.includes("Resident-Wise Financial Allocation & Solar Ledger"), "Page 3 must contain Master Ledger title");
assert.ok(page3Text.includes("BUILDING TOTALS (32 FLATS)"), "Page 3 must contain Master Ledger 32 flats totals");

const page4Text = samplePages[3].textContent;
assert.ok(page4Text.includes("Terms & Conditions, Warranty and Details"), "Page 4 must contain Warranty and Details");
assert.ok(page4Text.includes("SOLAR PANELS"), "Page 4 must contain product warranty table");

const page5Text = samplePages[4].textContent;
assert.ok(page5Text.includes("Terms and Conditions (Contd.)"), "Page 5 must contain Terms and Conditions (Contd.)");
assert.ok(page5Text.includes("MSEDCL Net Metering"), "Page 5 must contain MSEDCL Net Metering terms");

// 9b. Verify Master Ledger table columns, colgroup definition and end-column visibility
const ledgerTable = samplePages[2].querySelector(".pdf-ledger-table");
assert.ok(ledgerTable, "Master ledger table must exist");
const headerCells = Array.from(ledgerTable.querySelectorAll("thead th"));
assert.equal(headerCells.length, 16, "Master ledger must have 16 columns matching PDF export");
const colElements = Array.from(ledgerTable.querySelectorAll("colgroup col"));
assert.equal(colElements.length, 16, "Colgroup must define 16 col elements to prevent table overflow");
const headerNames = headerCells.map(h => h.textContent.trim().replace(/\s+/g, " "));
assert.ok(headerNames.some(h => h.includes("Post Bill")), "Column 'Post Bill' must be present at the end");
assert.ok(headerNames.some(h => h.includes("Payback")), "Column 'Payback' must be present at the end");
assert.ok(headerNames.some(h => h.includes("Loan")), "Column 'Loan' must be present at the end");

// 10. Test In-place text editing on Building Proposal preview with password 'editprop'
const bldgUnlockBtn = document.getElementById("sampleViewUnlockEditBtn");
const bldgPwdInput = document.getElementById("sampleViewPasswordInput");
const bldgConfirmBtn = document.getElementById("sampleViewConfirmUnlockBtn");

bldgUnlockBtn.click();
bldgPwdInput.value = "editprop";
bldgConfirmBtn.click();

const editableBldgCell = samplePages[2].querySelector(".pdf-table td span.editable-field");
assert.ok(editableBldgCell, "Editable field must exist on building ledger table");
assert.equal(editableBldgCell.getAttribute("contenteditable"), "true", "Building ledger table text must be editable with password 'editprop'");

// Lock edits
bldgUnlockBtn.click();
assert.notEqual(editableBldgCell.getAttribute("contenteditable"), "true", "Building ledger text must no longer be editable after locking");

// Close Sample View modal
document.getElementById("closeSampleViewModalBtn")?.click();

// 11. Test Option: 'Include Full Individual Resident Sheets'
includeIndivCheckbox.checked = true;
openPdfBtn.click();

const fullPages = samplePagesContainer.querySelectorAll(".pdf-sample-page");
assert.equal(fullPages.length, 5 + 32, "When 'Include Full Individual Resident Sheets' is checked, proposal must include 5 base pages + all 32 individual flat sheets!");

const individualFlatPage = fullPages[3].textContent;
assert.ok(individualFlatPage.includes("Official Solar Proposal — Flat 101"), "Individual sheet must have customized flat header");
assert.ok(fullPages[fullPages.length - 2].textContent.includes("Terms & Conditions, Warranty and Details"), "Terms & Conditions must appear chronologically at the bottom after individual sheets");
assert.ok(individualFlatPage.includes("ELECTRICITY BILL COMPARISON: BEFORE VS AFTER SOLAR"), "Individual sheet must NOT skip electricity bill comparison");
assert.ok(
  individualFlatPage.includes("INVESTMENT, GST & PM SURYA GHAR SUBSIDY BREAKDOWN") ||
  individualFlatPage.includes("INVESTMENT & PM SURYA GHAR SUBSIDY BREAKDOWN") ||
  individualFlatPage.includes("INVESTMENT & FIXED-QUANTUM SUBSIDY BREAKDOWN"),
  "Individual sheet must NOT skip investment & subsidy breakdown"
);
assert.ok(individualFlatPage.includes("WARRANTIES & TURNKEY SCOPE OF DELIVERY"), "Individual sheet must NOT skip scope of work");
assert.ok(individualFlatPage.includes("16 mm and 14 mm copper bonded earthing electrode rods"), "Individual sheet must specify 16mm and 14mm earthing rods");

document.getElementById("closeSampleViewModalBtn")?.click();

// 11b. Test Changing Customer/Building Name via Modal without Fallback Bug
const quickChangeCustomerBtn = document.getElementById("quickChangeCustomerBtn");
assert.ok(quickChangeCustomerBtn, "Quick Change Customer button must exist");
quickChangeCustomerBtn.click();

const changeCustModal = document.getElementById("changeCustomerModal");
assert.ok(changeCustModal && changeCustModal.style.display !== "none", "Change customer modal must be open");

const modalCustNameInput = document.getElementById("modalCustomerName");
const modalCustAddrInput = document.getElementById("modalCustomerAddress");
const modalUpdateBtn = document.getElementById("modalUpdateCustomerOnlyBtn");

modalCustNameInput.value = "Gokuldham Heights CHS";
modalCustAddrInput.value = "Kothrud, Pune, Maharashtra - 411038";
modalUpdateBtn.click();

assert.equal(changeCustModal.style.display, "none", "Modal must close after update");
assert.equal(document.getElementById("proposalToCustomerName")?.textContent, "Gokuldham Heights CHS", "Proposal Prepared For name must be updated immediately");
assert.equal(window.appState.buildingConfig?.buildingName, "Gokuldham Heights CHS", "buildingConfig.buildingName must be updated");
assert.equal(window.appState.buildingData?.buildingName, "Gokuldham Heights CHS", "buildingData.buildingName must be updated");
assert.equal(document.getElementById("buildingNameInput")?.value, "Gokuldham Heights CHS", "buildingNameInput value must be updated");

// Trigger re-render to verify it does NOT fall back to original name
window.render();
assert.equal(document.getElementById("proposalToCustomerName")?.textContent, "Gokuldham Heights CHS", "Proposal Prepared For name must NOT fall back after render()");

// 11c. Test Hiding CAD Layout Blueprint (#showCadDiagram)
const showCadCheckbox = document.getElementById("showCadDiagram");
assert.ok(showCadCheckbox, "showCadDiagram checkbox must exist");

// Uncheck CAD diagram and uncheck individual sheets
includeIndivCheckbox.checked = false;
showCadCheckbox.checked = false;
showCadCheckbox.dispatchEvent(new window.Event("change"));

openPdfBtn.click();
const noCadPages = samplePagesContainer.querySelectorAll(".pdf-sample-page");
assert.equal(noCadPages.length, 4, "Building proposal must only have 4 pages when CAD diagram is unchecked");

const noCadContent = samplePagesContainer.textContent;
assert.ok(!noCadContent.includes("Shared Rooftop Layout & Demarcated Flat Panel Allocation"), "Shared Rooftop Layout & Demarcated Flat Panel Allocation MUST be hidden when CAD is unchecked");
assert.ok(noCadPages[0].textContent.includes("Gokuldham Heights CHS"), "Page 1 must show updated building name");
assert.ok(noCadPages[1].textContent.includes("2. Resident-Wise Financial Allocation & Solar Ledger"), "Master ledger must be numbered as section 2 when CAD is hidden");
assert.ok(noCadPages[2].textContent.includes("3. Terms & Conditions, Warranty and Details"), "Warranty must be numbered as section 3 when CAD is hidden");

document.getElementById("closeSampleViewModalBtn")?.click();

// Re-check CAD diagram to verify it restores
showCadCheckbox.checked = true;
showCadCheckbox.dispatchEvent(new window.Event("change"));

openPdfBtn.click();
const restoredCadPages = samplePagesContainer.querySelectorAll(".pdf-sample-page");
assert.equal(restoredCadPages.length, 5, "Building proposal must have 5 pages when CAD diagram is re-checked");
assert.ok(samplePagesContainer.textContent.includes("Shared Rooftop Layout & Demarcated Flat Panel Allocation"), "CAD section must be restored when showCadDiagram is checked");
assert.ok(restoredCadPages[2].textContent.includes("3. Resident-Wise Financial Allocation & Solar Ledger"), "Master ledger must be numbered as section 3 when CAD is shown");
assert.ok(restoredCadPages[3].textContent.includes("4. Terms & Conditions, Warranty and Details"), "Warranty must be numbered as section 4 when CAD is shown");

document.getElementById("closeSampleViewModalBtn")?.click();

// 12. Test Manual Reset & Redo Demarcation Button in Rooftop CAD (Multi-Meter Mode)
{
  const redoDemarcationBtn = document.getElementById("cadRedoDemarcationBtn");
  assert.ok(redoDemarcationBtn, "cadRedoDemarcationBtn must exist in CAD toolbar");
  assert.equal(redoDemarcationBtn.style.display, "inline-flex", "cadRedoDemarcationBtn must be visible in multi-building mode");

  const imgRedoBtn = document.getElementById("cadImageRedoDemarcationBtn");
  assert.ok(imgRedoBtn, "cadImageRedoDemarcationBtn must exist in Image Drawer");

  const cadInst2 = window.cad;
  assert.ok(cadInst2, "CAD instance must exist");

  // Simulate uploaded rooftop aerial image
  cadInst2.image = {
    element: { width: 800, height: 600 },
    isLoaded: true,
    x: cadInst2.roofX || 50,
    y: cadInst2.roofY || 50,
    scale: 1.0,
    rotation: 0,
    locked: false
  };

  // Add obstacle cutout over newly identified obstacle on rooftop image
  cadInst2.cutouts = [{
    id: "cutout_lift_room",
    type: "cutout",
    shape: "rectangle",
    x: (cadInst2.roofX || 50) + 15,
    y: (cadInst2.roofY || 50) + 15,
    w: 80,
    h: 60
  }];

  // Click manual Reset & Redo Demarcation button
  redoDemarcationBtn.click();

  assert.ok(cadInst2.panels.length > 0, "Panels must be placed on roof after Reset & Redo Demarcation");
  const liftCutout = cadInst2.cutouts[0];
  for (const p of cadInst2.panels) {
    // Verify no panel collides with the obstacle cutout
    const overlaps = !(
      p.x + p.w <= liftCutout.x ||
      p.x >= liftCutout.x + liftCutout.w ||
      p.y + p.h <= liftCutout.y ||
      p.y >= liftCutout.y + liftCutout.h
    );
    assert.ok(!overlaps, "Panels must avoid collision with newly placed rooftop obstacle cutout");

    // Verify all placed panels carry flat demarcation
    assert.ok(p.flatColor, "Panel must have demarcated flatColor");
    assert.ok(p.flatLabel, "Panel must have demarcated flatLabel");
    assert.ok(p.customerName, "Panel must have demarcated customerName");
  }

  // Test clicking Reset All Panels clears both panels and demarcation
  const clearPanelsBtn = document.getElementById("cadClearPanelsBtn");
  clearPanelsBtn?.click();
  assert.equal(cadInst2.panels.length, 0, "Reset All Panels must clear panels array");
  assert.equal(cadInst2.multiCustomerFlats, null, "Reset All Panels must clear multiCustomerFlats");

  // Test clicking Autofill Panels re-places and re-demarcates
  const autoPlaceBtnElem = document.getElementById("cadAutoPlaceBtn");
  autoPlaceBtnElem?.click();
  assert.ok(cadInst2.panels.length > 0, "Autofill Panels must re-populate panels");
  assert.ok(cadInst2.panels[0].flatColor, "Autofill in building mode must re-demarcate flats");

  // Test clicking Image Drawer Redo Demarcation button
  imgRedoBtn.click();
  assert.ok(cadInst2.panels.length > 0, "Image drawer redo demarcation button must function cleanly");
  assert.ok(cadInst2.panels[0].flatLabel, "Image drawer redo demarcation must assign flat labels");

  // Test Building Studio Proportional CAD Sync button
  const syncCadBtn = document.getElementById("syncCadPanelsBtn");
  syncCadBtn?.click();
  assert.ok(cadInst2.panels.length > 0, "Sync CAD Panels button must trigger reset & redo demarcation");
  assert.ok(cadInst2.panels[0].flatColor, "Sync CAD Panels must produce demarcated panels");

  modeSingleBtn.click();
  assert.equal(window.appState.proposalMode, "single", "Proposal mode must restore to 'single'");
  assert.equal(redoDemarcationBtn.style.display, "none", "cadRedoDemarcationBtn must be hidden in single customer mode");
  assert.equal(imgRedoBtn.style.display, "none", "cadImageRedoDemarcationBtn must be hidden in single customer mode");
  assert.equal(bldgTabBtn.style.display, "none", "Building Studio tab must be hidden in single customer mode");
}
const restoredName = document.getElementById("customerName")?.value;
assert.notEqual(restoredName, "Shivaji Heights Co-op Housing Society", "Single customer name must be restored when switching back");

console.log("✓ Multi-Customer Building Solar Proposal Studio & Cross-Workspace Synchronization verified successfully!");

// 13. Regression Test: Single-Customer #showCadDiagram Tick/Untick & #cadTogglePdfReportBtn Sync
{
  const showCadCb = document.getElementById("showCadDiagram");
  const cadToggleBtn = document.getElementById("cadTogglePdfReportBtn");
  const openBtn = document.getElementById("openSampleViewBtn");
  const pagesBox = document.getElementById("pdfSampleViewPages");
  const closeBtn = document.getElementById("closeSampleViewModalBtn");
  const statusStrip = document.getElementById("proposalSectionsLiveStatus");

  assert.ok(showCadCb && cadToggleBtn && openBtn && pagesBox, "Proposal CAD toggle & sample preview elements must exist");
  assert.equal(window.appState.proposalMode, "single", "Must be in single-customer mode");

  // Untick Include CAD Layout Blueprint
  showCadCb.checked = false;
  showCadCb.dispatchEvent(new window.Event("change"));
  assert.equal(cadToggleBtn.classList.contains("active"), false, "CAD toolbar button must reflect unticked #showCadDiagram");
  assert.ok(statusStrip?.textContent.includes("CAD Blueprint: Hidden"), "Live status strip must indicate CAD Blueprint is hidden");

  openBtn.click();
  const singlePagesNoCad = pagesBox.querySelectorAll(".pdf-sample-page");
  assert.ok(singlePagesNoCad.length >= 5, "Rendered pages must exist");
  assert.ok(!pagesBox.textContent.includes("Rooftop Layout & Solar Array CAD Plan"), "Single-customer Sample PDF MUST omit CAD Blueprint page when unticked");
  assert.ok(pagesBox.textContent.includes("2. Financial Quote & Scope of Work"), "Single-customer quote must renumber to Section 2 when CAD is hidden");
  closeBtn?.click();

  // Re-tick via CAD toolbar toggle button
  cadToggleBtn.click();
  assert.equal(showCadCb.checked, true, "Clicking CAD toolbar button must re-tick #showCadDiagram");
  assert.equal(cadToggleBtn.classList.contains("active"), true, "CAD toolbar button must look active again");
  assert.ok(statusStrip?.textContent.includes("CAD Blueprint: Included"), "Live status strip must indicate CAD Blueprint is included");

  openBtn.click();
  assert.ok(pagesBox.textContent.includes("2. Rooftop Layout & Solar Array CAD Plan"), "Single-customer Sample PDF must restore CAD Blueprint when re-ticked");
  closeBtn?.click();
}

// 14. Regression Test: Interactive #paneLoan Controls (Custom Tenure with Bill > 0, Amortization Schedule, Reset Auto)
{
  const pModeEl = document.getElementById("paymentMode");
  const monthlyBillEl = document.getElementById("monthlyBill");
  monthlyBillEl.value = "5200";
  pModeEl.value = "loan";
  pModeEl.dispatchEvent(new window.Event("change"));

  const tenurePill = document.querySelector('.loan-mode-pill[data-loan-mode="tenure"]');
  const paneTenureInput = document.getElementById("paneLoanTenureMonths");
  const paneRateInput = document.getElementById("paneLoanInterestRate");
  const schedBox = document.getElementById("loanScheduleContainer");
  const bannerEl = document.getElementById("paneLoanStatusBanner");

  assert.ok(tenurePill && paneTenureInput && paneRateInput && schedBox, "#paneLoan interactive controls must exist");
  assert.equal(bannerEl?.style.display, "none", "Upfront banner must be hidden when With Bank Loan is active");

  tenurePill.click();
  paneTenureInput.value = "84";
  paneTenureInput.dispatchEvent(new window.Event("input"));

  assert.equal(document.getElementById("internalLoanTenureMonths")?.value, "84", "Internal tenure field must sync from #paneLoan");
  assert.equal(window.appState.estimates?.recommended?.financing?.tenureMonths, 84, "Fixed 84m tenure must calculate even with monthlyBill = 5200");
  assert.ok(schedBox.textContent.includes("Year 7"), "Loan schedule must render Year 7 for 84-month tenure");

  // Explicit 0% interest preservation
  paneRateInput.value = "0";
  paneRateInput.dispatchEvent(new window.Event("input"));
  assert.equal(window.appState.estimates?.recommended?.financing?.totalInterest, 0, "0% bank interest rate must calculate ₹0 total interest");

  // Reset Auto restores bill-matched tenure
  document.getElementById("paneLoanResetAutoBtn")?.click();
  assert.equal(paneTenureInput.value, "0", "Reset Auto must clear fixed tenure back to 0 (Auto)");
  assert.equal(paneRateInput.value, "7", "Reset Auto must restore 7% default interest rate");
  pModeEl.value = "upfront";
  pModeEl.dispatchEvent(new window.Event("change"));
  assert.equal(bannerEl?.style.display, "flex", "Upfront banner must show cleanly inside #paneLoan when paymentMode === 'upfront'");
}

// 15. Regression Tests: Auto Bill Breakdown Sync, LT-I Fixed Charge, Panel Rate Sync, & CRM Archive Load
{
  const unitsEl = document.getElementById("monthlyUnits");
  const billEl = document.getElementById("monthlyBill");
  const fixedEl = document.getElementById("billFixedCharges");
  const energyEl = document.getElementById("billEnergyCharges");
  const catEl = document.getElementById("consumerCategory");
  const fcConfigEl = document.getElementById("fixedCharge");

  // Initial hardcoded 4738 should dynamically update when units/bill change
  unitsEl.value = "700";
  billEl.value = "8200";
  unitsEl.dispatchEvent(new window.Event("input"));
  assert.notEqual(Number(energyEl.value), 4738, "billEnergyCharges must auto-recalculate when monthlyUnits/monthlyBill change");

  // Switching LT-II -> LT-I must preserve LT-I connection fixed charge (130), not 0
  catEl.value = "LT-II";
  catEl.dispatchEvent(new window.Event("change"));
  catEl.value = "LT-I";
  catEl.dispatchEvent(new window.Event("change"));
  assert.equal(Number(fcConfigEl.value), 130, "Switching back to LT-I must restore Rs 130 fixed charge instead of 0");
  assert.equal(Number(fixedEl.value), 130, "Sidebar Current Bill Fixed Charges must reflect Rs 130");

  // Panel rate family matching (#panelType toggle switches quick rate & offgrid uses nonDcrRatePerWp)
  const pTypeEl = document.getElementById("panelType");
  const pRateEl = document.getElementById("panelRate");
  pTypeEl.value = "nonDcr";
  pTypeEl.dispatchEvent(new window.Event("change"));
  assert.equal(Number(pRateEl.value), 13.5, "Switching panelType to nonDcr must sync quick panelRate to 13.5");
  pTypeEl.value = "dcr";
  pTypeEl.dispatchEvent(new window.Event("change"));
  assert.equal(Number(pRateEl.value), 22, "Switching panelType back to dcr must sync quick panelRate to 22");
}

// 16. Regression Test: Multi-Meter Separate Inverters Visible in Financials & Savings
{
  window.appState.proposalMode = "single";
  document.getElementById("meteringModeMultiBtn")?.click();
  window.appState.meters = [
    { id: "mm_1", label: "Flat 101", consumerNumber: "111122223331", sanctionedLoad: 3, monthlyUnits: 250, monthlyBill: 2800, consumerCategory: "LT-I", connectionPhase: "1-phase", allocatedKw: 2 },
    { id: "mm_2", label: "Flat 102", consumerNumber: "111122223332", sanctionedLoad: 4, monthlyUnits: 350, monthlyBill: 4000, consumerCategory: "LT-I", connectionPhase: "1-phase", allocatedKw: 3 },
  ];
  // Trigger recalculation & re-render
  document.getElementById("mmEqualDistributeBtn")?.click();
  const monthlyUnitsEl = document.getElementById("monthlyUnits");
  monthlyUnitsEl?.dispatchEvent(new window.Event("change"));
  document.getElementById("workspaceTabFinancialsBtn")?.click();

  const costBreakupHtml = document.getElementById("costBreakup")?.innerHTML || "";
  const multiSubHtml = document.getElementById("financialMultiSubsidyList")?.innerHTML || "";
  const multiSubCard = document.getElementById("financialMultiSubsidyCard");

  assert.equal(multiSubCard?.style.display, "block", "Multi-Flat card in Financials & Savings must be visible in multi-meter mode");
  assert.ok(costBreakupHtml.includes("Separate On-grid Inverters (2 Flats)"), "Itemized Cost Breakup must label Separate Inverters for multi-meter flats");
  assert.ok(costBreakupHtml.includes("multi-inverter-breakup-box"), "Itemized Cost Breakup must render the per-flat inverter breakdown box");
  assert.ok(costBreakupHtml.includes("Flat 101") && costBreakupHtml.includes("Flat 102"), "Per-flat inverter breakdown must list each flat");
  assert.ok(multiSubHtml.includes("⚡"), "Multi-Flat Subsidy/Allocation cards in Financials & Savings must show each flat's dedicated inverter");

  // Switch back to single meter mode so following tests are clean
  document.getElementById("meteringModeSingleBtn")?.click();
}

// 17. Regression Test: CAD Roof Dimensions, Walkway Size & Panel Positions Preserved Across Tab Switches
{
  const cad = getActiveRooftopCAD();
  cad.setRoofDimensions(40, 30);
  cad.addDefaultHorizontalPathway();
  cad.panels = [];
  cad.setRequiredPanels(8, 1123, 2279);
  cad.autoPlaceRemainingPanels("portrait");

  const origRoofL = cad.roofLengthFt;
  const origRoofB = cad.roofBreadthFt;
  const origPwLen = cad.pathways[0].lengthFt;
  const origPwBreadth = cad.pathways[0].breadthFt;
  const origPanelOffsets = cad.panels.map((p) => ({
    dxFt: (p.x - cad.roofX) / cad.scalePxPerFt,
    dyFt: (p.y - cad.roofY) / cad.scalePxPerFt,
  }));

  // Switch from CAD -> Financials -> CRM -> back to CAD
  document.getElementById("workspaceTabFinancialsBtn")?.click();
  document.getElementById("workspaceTabCrmBtn")?.click();
  document.getElementById("workspaceTabCadBtn")?.click();

  // Trigger a global render (e.g. changing margin or clicking an input) after adding walkway
  document.getElementById("monthlyBill").dispatchEvent(new window.Event("input"));

  assert.equal(cad.roofLengthFt, origRoofL, "CAD base roof length must NOT change after adding walkway and switching tabs");
  assert.equal(cad.roofBreadthFt, origRoofB, "CAD base roof breadth must NOT change after adding walkway and switching tabs");
  assert.equal(document.getElementById("cadRoofLength")?.value, String(origRoofL), "CAD Length UI input must preserve base roof length");
  assert.equal(document.getElementById("cadRoofBreadth")?.value, String(origRoofB), "CAD Breadth UI input must preserve base roof breadth");
  assert.equal(cad.pathways[0].lengthFt, origPwLen, "CAD walkway lengthFt must NOT change across tab switches");
  assert.equal(cad.pathways[0].breadthFt, origPwBreadth, "CAD walkway breadthFt must NOT change across tab switches");
  cad.panels.forEach((p, i) => {
    const newDx = (p.x - cad.roofX) / cad.scalePxPerFt;
    const newDy = (p.y - cad.roofY) / cad.scalePxPerFt;
    assert.ok(Math.abs(newDx - origPanelOffsets[i].dxFt) < 0.05, `Panel ${i} X position in feet must stay fixed across tab switches`);
    assert.ok(Math.abs(newDy - origPanelOffsets[i].dyFt) < 0.05, `Panel ${i} Y position in feet must stay fixed across tab switches`);
  });
}

// 18. Save & Lock CAD Drawing UI & Comprehensive Freeze Verification
{
  console.log("\nTesting Save & Lock CAD Drawing UI & Freeze Controls...");
  const cad = getActiveRooftopCAD();
  assert.ok(cad, "CAD instance must be available");

  const lockBtn = document.getElementById("cadLockDrawingBtn");
  const lockBanner = document.getElementById("cadLockBanner");
  const bannerUnlockBtn = document.getElementById("cadBannerUnlockBtn");
  const inspectorNotice = document.getElementById("inspectorLockNotice");
  const autoPlaceBtn = document.getElementById("cadAutoPlaceBtn");
  const clearPanelsBtn = document.getElementById("cadClearPanelsBtn");
  const roofLenInput = document.getElementById("cadRoofLength");
  const roofBrInput = document.getElementById("cadRoofBreadth");

  assert.ok(lockBtn, "Save & Lock Drawing button must exist in CAD toolbar");
  assert.ok(lockBanner, "Lock banner alert must exist in workspace");
  assert.ok(bannerUnlockBtn, "Banner unlock button must exist");
  assert.ok(inspectorNotice, "Inspector lock notice must exist");

  // Initial state: unlocked
  assert.equal(cad.isLocked, false, "Drawing must initially be unlocked");
  assert.equal(lockBanner.style.display, "none", "Lock banner must initially be hidden");
  assert.equal(inspectorNotice.style.display, "none", "Inspector lock notice must initially be hidden");

  // Place baseline panels and set roof dimensions
  cad.setRoofDimensions(36, 28);
  cad.panels = [];
  cad.setRequiredPanels(6, 1123, 2279);
  cad.autoPlaceRemainingPanels("portrait");
  const baselinePanelCount = cad.panels.length;
  assert.equal(baselinePanelCount, 6, "Must have placed 6 panels before locking");

  // Click Save & Lock Drawing
  lockBtn.click();
  assert.equal(cad.isLocked, true, "Drawing must be locked after clicking lock button");
  assert.ok(lockBtn.classList.contains("locked"), "Lock button must have .locked CSS class");
  assert.ok(lockBtn.textContent.includes("Locked"), "Lock button text must indicate 'Locked'");
  assert.equal(lockBanner.style.display, "flex", "Lock banner must be displayed as flex when locked");
  assert.equal(inspectorNotice.style.display, "inline-flex", "Inspector notice must be displayed when locked");

  // Check localStorage persistence
  assert.equal(window.localStorage.getItem("solar_cad_is_locked"), "true", "localStorage 'solar_cad_is_locked' must be 'true'");
  assert.ok(window.localStorage.getItem("solar_cad_locked_state"), "localStorage 'solar_cad_locked_state' must contain serialized snapshot");

  // Check that mutation controls are disabled
  assert.equal(autoPlaceBtn.disabled, true, "Auto-place button must be disabled when locked");
  assert.equal(clearPanelsBtn.disabled, true, "Clear panels button must be disabled when locked");
  assert.equal(roofLenInput.disabled, true, "Roof length input must be disabled when locked");
  assert.equal(roofBrInput.disabled, true, "Roof breadth input must be disabled when locked");

  // Attempt mutations while locked
  cad.setRoofDimensions(99, 99);
  assert.equal(cad.roofLengthFt, 36, "Roof length must NOT change while locked");
  assert.equal(cad.roofBreadthFt, 28, "Roof breadth must NOT change while locked");

  cad.clearAllPanels();
  assert.equal(cad.panels.length, baselinePanelCount, "Panels must NOT be cleared while locked");

  cad.placePanel();
  assert.equal(cad.panels.length, baselinePanelCount, "New panels must NOT be placed while locked");

  // Check clicking on banner unlock button
  bannerUnlockBtn.click();
  assert.equal(cad.isLocked, false, "Drawing must be unlocked after clicking banner unlock button");
  assert.ok(!lockBtn.classList.contains("locked"), "Lock button must not have .locked CSS class after unlock");
  assert.equal(lockBanner.style.display, "none", "Lock banner must be hidden after unlock");
  assert.equal(inspectorNotice.style.display, "none", "Inspector lock notice must be hidden after unlock");
  assert.equal(window.localStorage.getItem("solar_cad_is_locked"), null, "localStorage 'solar_cad_is_locked' must be cleared after unlock");
  assert.equal(autoPlaceBtn.disabled, false, "Auto-place button must be re-enabled after unlock");
  assert.equal(clearPanelsBtn.disabled, false, "Clear panels button must be re-enabled after unlock");

  console.log("✓ Save & Lock CAD Drawing UI & Freeze Controls verified successfully!");
}

// =========================================================================
// TEST 10: Optional AC & DC Cabling Ticker in Financials & Savings, Editable Rates & PDF Reflection
// =========================================================================
{
  console.log("\nTesting Optional AC & DC Cabling Ticker, Editable Rates & PDF Reflection...");
  const acRateInput = document.getElementById("acCableRate");
  const dcRedRateInput = document.getElementById("dcRedCableRate");
  const dcBlackRateInput = document.getElementById("dcBlackCableRate");
  const includeCablingChk = document.getElementById("includeCabling");
  const cablingControls = document.getElementById("cablingLengthControls");
  const acLenInput = document.getElementById("acCableLength");
  const dcLenInput = document.getElementById("dcCableLength");
  const financialTotalEl = document.getElementById("financialTotalCost");
  const proposalCabNoteEl = document.getElementById("proposalCablingNote");

  assert.ok(acRateInput && dcRedRateInput && dcBlackRateInput, "AC & DC cable rate inputs must exist in Pricing & Settings");
  assert.equal(acRateInput.value, "131", "Default AC cable rate must be 131");
  assert.equal(dcRedRateInput.value, "59", "Default DC Red cable rate must be 59");
  assert.equal(dcBlackRateInput.value, "59", "Default DC Black cable rate must be 59");

  assert.ok(includeCablingChk && cablingControls && acLenInput && dcLenInput, "Cabling ticker and length controls must exist in Financials & Savings");
  assert.equal(includeCablingChk.checked, false, "Cabling ticker must be OFF by default");
  assert.equal(cablingControls.style.display, "none", "Length controls must be hidden when cabling ticker is OFF");

  const totalBefore = financialTotalEl.textContent;

  // Turn ON cabling ticker
  includeCablingChk.checked = true;
  includeCablingChk.dispatchEvent(new window.Event("change", { bubbles: true }));

  assert.equal(cablingControls.style.display, "block", "Length controls must be visible when cabling ticker is ON");
  assert.notEqual(financialTotalEl.textContent, totalBefore, "Total System Cost must update when cabling is turned ON");
  assert.ok(proposalCabNoteEl.textContent.includes("15m") && proposalCabNoteEl.textContent.includes("20m"), "Proposal cabling note must reflect selected lengths");

  // Select custom length via preset button & input, and edit DC Red rate
  const preset30m = document.querySelector('.cable-len-preset[data-target="acCableLength"][data-len="30"]');
  assert.ok(preset30m, "30m AC cable preset button must exist");
  preset30m.click();
  assert.equal(acLenInput.value, "30", "AC cable length must update to 30m on preset click");

  dcRedRateInput.value = "70";
  dcRedRateInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  const totalWithCustomRate = financialTotalEl.textContent;
  assert.ok(document.getElementById("dcCableRateLabel").textContent.includes("₹70+₹59/m"), "DC cable rate preview must reflect edited Red rate");

  // Verify PDF Sample View HTML reflects cabling inclusion & lengths
  const sampleBtn = document.getElementById("openSampleViewBtn");
  sampleBtn.click();
  const modalBody = document.getElementById("pdfSampleViewPages");
  assert.ok(modalBody && modalBody.innerHTML.includes("30m") && modalBody.innerHTML.includes("20m"), "PDF Sample View must reflect AC 30m and DC 20m cabling");
  assert.ok(modalBody.innerHTML.includes("Solar Cabling"), "PDF Sample View quote must show included Solar Cabling line");
  const sampleModalEl = document.getElementById("pdfSampleViewModal");
  if (sampleModalEl) sampleModalEl.style.display = "none";

  // Turn OFF cabling ticker and confirm it reverts cleanly
  includeCablingChk.checked = false;
  includeCablingChk.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(cablingControls.style.display, "none", "Length controls must hide again when cabling ticker is turned OFF");
  assert.equal(financialTotalEl.textContent, totalBefore, "Total System Cost must revert when cabling ticker is turned OFF");
  assert.notEqual(totalWithCustomRate, totalBefore);

  console.log("✓ Optional AC & DC Cabling Ticker, Editable Rates & PDF Reflection verified successfully!");
}

// =========================================================================
// TEST 11: Panel Make Presets, Transport Cost (₹3,000) & Feston Micro Inverters UI
// =========================================================================
{
  console.log("\nTesting Panel Make Presets, Transport Cost & Feston Micro Inverters UI...");
  const panelMakeInput = document.getElementById("panelMake");
  const panelRateInput = document.getElementById("panelRate");
  const panelWpInput = document.getElementById("panelWp");
  const transportInput = document.getElementById("transportCost");
  const invModelSelect = document.getElementById("inverterModelOverride");

  assert.ok(transportInput, "Transport Cost input must exist in Pricing & Settings");
  assert.equal(transportInput.value, "3000", "Default Transport Cost must be 3000");

  assert.ok(invModelSelect, "Inverter option/model select must exist");
  const invOptVals = Array.from(invModelSelect.options).map((o) => o.value);
  assert.ok(invOptVals.includes("feston_micro_1kw"), "FESTON MICRO 1 KW 1 PHASE option must exist");
  assert.ok(invOptVals.includes("feston_micro_2_2kw"), "FESTON 2.2 KW 1 PHASE MICRO INVERTER option must exist");

  // Select Adani panel make -> rate 25.5, default 630 Wp
  panelMakeInput.value = "Adani";
  panelMakeInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(panelRateInput.value, "25.5", "Adani must set panel rate to 25.5");
  assert.equal(panelWpInput.value, "630", "Adani must set default panel Wp to 630");

  // Select Waaree -> 24.7, 615 Wp
  panelMakeInput.value = "Waaree";
  panelMakeInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(panelRateInput.value, "24.7", "Waaree must set panel rate to 24.7");
  assert.equal(panelWpInput.value, "615", "Waaree must set default panel Wp to 615");

  // Select Feston 2.2 kW Micro Inverter
  invModelSelect.value = "feston_micro_2_2kw";
  invModelSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.ok(document.getElementById("costBreakup").innerHTML.includes("Transport Cost"), "Cost breakup must include Transport Cost");

  // Restore defaults
  invModelSelect.value = "auto";
  invModelSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  panelMakeInput.value = "Sova";
  panelMakeInput.dispatchEvent(new window.Event("change", { bubbles: true }));
  document.getElementById("panelWp").value = "550";
  document.getElementById("ratesPanelWp").value = "550";
  document.getElementById("tierCWp").value = "550";
  document.getElementById("panelRate").value = "22";
  document.getElementById("panelDcrRate").value = "22";
  document.getElementById("panelDcrRate").dispatchEvent(new window.Event("input", { bubbles: true }));

  console.log("✓ Panel Make Presets, Transport Cost & Feston Micro Inverters UI verified successfully!");
}

// =========================================================================
// TEST 12: Panel Brand Cost Categories (A, B, C) in Pricing, Financials & PDF (No per-Wp rates in Proposal)
// =========================================================================
{
  console.log("\nTesting Panel Brand Cost Categories (A, B, C) in Pricing, Financials & PDF...");
  const tierADcrInput = document.getElementById("tierADcrRate");
  const tierANonDcrInput = document.getElementById("tierANonDcrRate");
  const tierBDcrInput = document.getElementById("tierBDcrRate");
  const tierBNonDcrInput = document.getElementById("tierBNonDcrRate");
  const tierCDcrInput = document.getElementById("panelDcrRate");
  const tierCNonDcrInput = document.getElementById("panelNonDcrRate");
  assert.ok(tierADcrInput && tierANonDcrInput && tierBDcrInput && tierBNonDcrInput && tierCDcrInput && tierCNonDcrInput, "Tier A, B & C rate inputs must exist in Pricing & Settings");
  assert.equal(tierADcrInput.value, "25.5");
  assert.equal(tierANonDcrInput.value, "15");
  assert.equal(tierBDcrInput.value, "23");
  assert.equal(tierBNonDcrInput.value, "14");
  assert.equal(tierCDcrInput.value, "22");
  assert.equal(tierCNonDcrInput.value, "13.5");

  // Verify Category C matches Total System Cost even after editing Transport Cost
  const transportEl = document.getElementById("transportCost");
  transportEl.value = "5000";
  transportEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  const totalDisplayed = document.getElementById("financialTotalCost").textContent.trim();
  const tierCards = document.getElementById("panelTierOptionsList").children;
  assert.equal(tierCards.length, 3, "Must render 3 tier cards");
  assert.ok(tierCards[2].textContent.includes(totalDisplayed), "Category C (lowest) must match updated Total (Inc. GST & Margin) in sync");
  transportEl.value = "3000";
  transportEl.dispatchEvent(new window.Event("input", { bubbles: true }));

  const tierListEl = document.getElementById("panelTierOptionsList");
  assert.ok(tierListEl, "Panel tier options list must exist in Financials & Savings");
  const finHtml = tierListEl.innerHTML;
  assert.ok(finHtml.includes("Category A") && finHtml.includes("Category B") && finHtml.includes("Category C"), "Financials must display Categories A, B, C");
  assert.ok(finHtml.includes("Adani") && finHtml.includes("UTL") && finHtml.includes("Sova"), "Financials must list brand options");
  assert.ok(!finHtml.includes("/Wp"), "Financials tier cards must NOT show per-Wp rates");

  // Verify PDF Sample View shows Categories A, B, C Total System Cost without per-Wp rates
  const sampleBtn = document.getElementById("openSampleViewBtn");
  sampleBtn.click();
  const modalBody = document.getElementById("pdfSampleViewPages");
  assert.ok(modalBody.innerHTML.includes("Panel Brand Category Options"), "PDF Sample View must include Panel Brand Category Options table");
  assert.ok(modalBody.innerHTML.includes("Category A") && modalBody.innerHTML.includes("Category B") && modalBody.innerHTML.includes("Category C"));
  assert.ok(modalBody.innerHTML.includes("background-color: #334155; color: #ffffff"), "Category table header must have dark #334155 background with #ffffff text");
  assert.ok(modalBody.innerHTML.includes("Cat A: Adani / Waaree / Premier / Usha | Cat B: UTL / Gautam | Cat C: Sova"), "Warranty table must list Solar Panel brands from Categories A, B, and C");
  assert.ok(modalBody.innerHTML.includes("Kraman") && modalBody.innerHTML.includes("Havells + Sighter") && modalBody.innerHTML.includes("Polycab") && modalBody.innerHTML.includes("Greatwhite") && modalBody.innerHTML.includes("Worldsun / Ningbo") && modalBody.innerHTML.includes("Kenbrook") && modalBody.innerHTML.includes("Steelgrip"), "Warranty table must include all Material Make List brands");
  assert.ok(modalBody.innerHTML.includes("Client Signature") && modalBody.innerHTML.includes("Date:"), "Proposal must include Client Signature and Date block at the end");
  assert.equal(document.getElementById("dailyGeneration").value, "5", "Default daily solar generation must be 5 kWh/kW");
  assert.ok(!modalBody.innerHTML.includes("25.5/Wp") && !modalBody.innerHTML.includes("23/Wp") && !modalBody.innerHTML.includes("22/Wp"), "Proposal PDF must NOT show per-Wp rates");
  const sampleModalEl = document.getElementById("pdfSampleViewModal");
  if (sampleModalEl) sampleModalEl.style.display = "none";

  console.log("✓ Panel Brand Cost Categories (A, B, C) verified successfully!");
}

// =========================================================================
// TEST 13: Building Studio Realtime kWp & Inverter Override Controls
// =========================================================================
{
  console.log("\nTesting Building Studio Realtime kWp & Inverter Override Controls...");
  const buildingTabBtn = document.getElementById("workspaceTabBuildingBtn");
  if (buildingTabBtn) buildingTabBtn.click();
  window.updateBuildingStudio();

  const tbody = document.getElementById("buildingFlatsTableBody");
  assert.ok(tbody, "Building flats table body must exist");
  const kwpInput0 = tbody.querySelector('input.flat-kwp-override[data-idx="0"]');
  const invSelect0 = tbody.querySelector('select.flat-inverter-override[data-idx="0"]');
  assert.ok(kwpInput0, "Per-flat kWp override input must exist");
  assert.ok(invSelect0, "Per-flat inverter override select must exist");
  assert.ok(Array.from(invSelect0.options).some(o => o.value === "feston_micro_1kw"), "Inverter override dropdown must include FESTON MICRO 1 KW");
  assert.ok(Array.from(invSelect0.options).some(o => o.value === "feston_micro_2_2kw"), "Inverter override dropdown must include FESTON 2.2 KW MICRO");

  const capBefore = document.getElementById("bldgKpiCapacity").textContent;
  const costBefore = document.getElementById("bldgKpiCost").textContent;

  // Realtime kWp override via input event
  kwpInput0.value = "7.5";
  kwpInput0.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.notEqual(document.getElementById("bldgKpiCapacity").textContent, capBefore, "KPI capacity must update in realtime when kWp is overridden");
  assert.notEqual(document.getElementById("bldgKpiCost").textContent, costBefore, "KPI cost must update in realtime when kWp is overridden");
  assert.equal(window.appState.buildingData.flatLedger[0].allocatedKw, 7.5, "Flat ledger allocatedKw must match realtime override");
  assert.equal(window.appState.buildingData.flatLedger[0].isKwOverridden, true);

  // Realtime inverter override via change event
  const costBeforeInv = document.getElementById("bldgKpiCost").textContent;
  invSelect0.value = "feston_micro_2_2kw";
  invSelect0.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(window.appState.buildingData.flatLedger[0].inverterModel, "FESTON 2.2 KW 1 PHASE MICRO INVERTER");
  assert.equal(window.appState.buildingData.flatLedger[0].inverterCost, 14200);
  assert.notEqual(document.getElementById("bldgKpiCost").textContent, costBeforeInv, "KPI cost must update in realtime when inverter is overridden");

  // Reset kWp back to auto
  const resetBtn0 = tbody.querySelector('.btn-flat-reset-kwp[data-idx="0"]');
  assert.ok(resetBtn0 && resetBtn0.style.display !== "none", "Reset kWp button must be visible when kWp is overridden");
  resetBtn0.click();
  assert.equal(window.appState.buildingData.flatLedger[0].isKwOverridden, false, "Resetting kWp must clear override flag");

  // Reset inverter back to auto
  const invSelectAfter = tbody.querySelector('select.flat-inverter-override[data-idx="0"]');
  invSelectAfter.value = "auto";
  invSelectAfter.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(window.appState.buildingData.flatLedger[0].isInverterOverridden, false, "Resetting inverter to auto must clear override flag");

  console.log("✓ Building Studio Realtime kWp & Inverter Override Controls verified successfully!");
}

// =========================================================================
// TEST 14: Selectable Panel Brand Category (A / B / C) End-to-End
// =========================================================================
{
  console.log("\nTesting Selectable Panel Brand Category (A / B / C)...");
  const singleTabBtn = document.getElementById("workspaceTabSingleBtn");
  if (singleTabBtn) singleTabBtn.click();

  const tierSelect = document.getElementById("selectedPanelCategory");
  assert.ok(tierSelect, "#selectedPanelCategory dropdown must exist in Financials & Savings");
  assert.equal(tierSelect.value, "C", "Default selected panel category must be C");

  const tierADcrValBefore = document.getElementById("tierADcrRate").value;
  const tierBDcrValBefore = document.getElementById("tierBDcrRate").value;
  const tierCDcrValBefore = document.getElementById("panelDcrRate").value;
  const costC = document.getElementById("financialTotalCost").textContent.trim();
  const netC = document.getElementById("financialNetCost").textContent.trim();
  const loanC = Number(window.appState.estimates.recommended.financing.principal || 0);

  // Switch to Category A via dropdown
  tierSelect.value = "A";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const costA = document.getElementById("financialTotalCost").textContent.trim();
  const netA = document.getElementById("financialNetCost").textContent.trim();
  const loanA = Number(window.appState.estimates.recommended.financing.principal || 0);
  const cardsA = document.getElementById("panelTierOptionsList").children;
  assert.notEqual(costA, costC, "Total System Cost must update when Category A is selected");
  assert.notEqual(netA, netC, "Net Payable Cost must update when Category A is selected");
  assert.ok(loanA > loanC, "Loan principal must recalculate higher for Category A");
  assert.ok(cardsA[0].textContent.includes(costA) && cardsA[0].textContent.includes("Selected"), "Category A card must match final cost and be marked Selected");
  assert.ok(!cardsA[2].textContent.includes("Selected"), "Category C card must no longer be marked Selected");

  // Ensure other tier rate inputs in Pricing & Settings were NOT clobbered
  assert.equal(document.getElementById("tierADcrRate").value, tierADcrValBefore);
  assert.equal(document.getElementById("tierBDcrRate").value, tierBDcrValBefore);
  assert.equal(document.getElementById("panelDcrRate").value, tierCDcrValBefore);

  // Verify PDF Sample View highlights Category A (Selected) with NO per-Wp rates
  document.getElementById("openSampleViewBtn").click();
  const modalBodyA = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(modalBodyA.includes("Category A (Selected)"), "PDF Sample View must mark Category A as (Selected)");
  assert.ok(modalBodyA.includes("Total System Cost (Inc. GST) (as payable to Aditya Cnergy) [Category A]"), "PDF Sample View Total System Cost line must reflect selected Category A");
  assert.ok(!modalBodyA.includes("Category C (Selected)"), "Category C must not be marked Selected in PDF when A is chosen");
  assert.ok(!modalBodyA.includes("25.5/Wp") && !modalBodyA.includes("23/Wp") && !modalBodyA.includes("22/Wp"), "Proposal PDF must NOT expose per-Wp rates");
  assert.ok(modalBodyA.includes("Payment Schedule") && modalBodyA.includes("30% Advance") && modalBodyA.includes("60% After Installation") && modalBodyA.includes("10% After Commissioning"), "PDF Sample View must show 3-phase Payment Schedule next to Total System Cost");
  assert.ok(modalBodyA.includes("ADITYA CNERGY") && modalBodyA.includes("HDFC") && modalBodyA.includes("50200128113112") && modalBodyA.includes("HDFC0001115"), "PDF Sample View must include Aditya Cnergy HDFC banking details");
  assert.ok(modalBodyA.includes("CNERGY GROUP") && modalBodyA.includes("Aditya Cnergy") && modalBodyA.includes("Datlion Cnergy Pvt. Ltd."), "PDF Sample View must show Cnergy Group with both entities");
  assert.ok(!/subsidiary|sister concern/i.test(modalBodyA), "PDF Sample View must NOT contain 'subsidiary' or 'sister concern'");

  // Verify Financials & Savings UI Payment Schedule & Banking Details card updates live with category
  const bankCard = document.getElementById("paymentScheduleAndBankCard");
  assert.ok(bankCard && bankCard.textContent.includes("ADITYA CNERGY") && bankCard.textContent.includes("HDFC") && bankCard.textContent.includes("50200128113112") && bankCard.textContent.includes("HDFC0001115"), "Financials UI must display Aditya Cnergy HDFC bank details");
  const p1A = document.getElementById("paymentPhase1Amt").textContent.trim();
  const p2A = document.getElementById("paymentPhase2Amt").textContent.trim();
  const p3A = document.getElementById("paymentPhase3Amt").textContent.trim();
  assert.ok(p1A !== "₹0" && p2A !== "₹0" && p3A !== "₹0", "Payment Schedule phase amounts must populate in Financials UI");
  const sampleModalEl = document.getElementById("pdfSampleViewModal");
  if (sampleModalEl) sampleModalEl.style.display = "none";

  // Switch to Category B by clicking its card directly
  cardsA[1].click();
  assert.equal(tierSelect.value, "B", "Clicking Category B card must sync #selectedPanelCategory dropdown");
  const costB = document.getElementById("financialTotalCost").textContent.trim();
  const loanB = Number(window.appState.estimates.recommended.financing.principal || 0);
  const cardsB = document.getElementById("panelTierOptionsList").children;
  assert.ok(cardsB[1].textContent.includes(costB) && cardsB[1].textContent.includes("Selected"), "Category B card must match final cost and be marked Selected");
  assert.ok(loanB > loanC && loanB < loanA, "Category B loan principal must be between Category C and Category A");

  // Reset back to Category C
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("financialTotalCost").textContent.trim(), costC, "Switching back to Category C must restore original final cost");

  console.log("✓ Selectable Panel Brand Category (A / B / C) verified successfully!");
}

// =========================================================================
// TEST 15: No Automatic Proposal Creation/Save on Open, Preview or PDF
// =========================================================================
{
  console.log("\nTesting No Automatic Proposal Save (Manual Save Only)...");
  localStorage.removeItem("solar_saved_proposals");
  localStorage.removeItem("solar_proposal_last_saved");
  window.createNewProposal();

  // Opening app / creating a fresh draft must NOT save a proposal
  const afterNew = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
  assert.equal(afterNew.length, 0, "Opening app / creating a new draft must NOT auto-save a proposal");

  // Opening Sample PDF View must NOT auto-create or save a proposal
  document.getElementById("openSampleViewBtn").click();
  const afterSample = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
  assert.equal(afterSample.length, 0, "Opening Sample PDF View must NOT auto-save a proposal");
  const sampleModal = document.getElementById("pdfSampleViewModal");
  if (sampleModal) sampleModal.style.display = "none";

  // Clicking Download Proposal PDF button must NOT auto-create or save a proposal
  const dlBtn = document.getElementById("downloadProposalButtonInternal");
  if (dlBtn) dlBtn.click();
  const afterDownload = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
  assert.equal(afterDownload.length, 0, "Clicking Download Proposal PDF must NOT auto-save a proposal");
  if (sampleModal) sampleModal.style.display = "none";

  // Updating customer details on an unsaved draft must NOT auto-create a proposal
  const modalCustName = document.getElementById("modalCustomerName");
  const modalUpdateOnly = document.getElementById("modalUpdateCustomerOnlyBtn");
  if (modalCustName && modalUpdateOnly) {
    modalCustName.value = "Draft Unsaved Customer";
    modalUpdateOnly.click();
    const afterUpdateOnly = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
    assert.equal(afterUpdateOnly.length, 0, "Updating customer info on an unsaved draft must NOT auto-save a proposal");
  }

  // Clicking Save Data manually MUST create and save the proposal
  const manualSaveBtn = document.getElementById("saveProposalButtonInternal");
  assert.ok(manualSaveBtn, "Manual Save Data button must exist");
  manualSaveBtn.click();
  const afterManualSave = JSON.parse(localStorage.getItem("solar_saved_proposals") || "[]");
  assert.equal(afterManualSave.length, 1, "Manual Save Data click MUST create and save exactly one proposal");

  console.log("✓ No Automatic Proposal Save (Manual Save Only) verified successfully!");
}

// =========================================================================
// TEST 16: Building Mode Panel Category Sync & 3-Column Category Table
// =========================================================================
{
  console.log("\nTesting Building Mode Category A Sync (even with Off-Grid selected) & 3-Column Table...");
  const buildingTabBtn = document.getElementById("workspaceTabBuildingBtn");
  if (buildingTabBtn) buildingTabBtn.click();

  // Simulate user having selected Off-Grid (nonDcr) option before/during Building Mode
  window.appState.selectedSystemIndex = 2;
  const tierSelect = document.getElementById("selectedPanelCategory");
  tierSelect.value = "A";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  window.updateBuildingStudio({ forceSyncFromLeft: true });

  const bSum = window.appState.buildingData.summary;
  assert.equal(bSum.selectedPanelCategory, "A");
  assert.equal(bSum.panelTierOptions[0].isSelected, true);
  assert.equal(
    bSum.panelTierOptions[0].totalPreSubsidy,
    bSum.totalBuildingGrossCost,
    "Building Mode Category A (Selected) total must exactly match Turnkey Project Value (Gross)"
  );
  assert.ok(
    bSum.panelTierOptions[0].totalPreSubsidy - bSum.panelTierOptions[1].totalPreSubsidy >
    bSum.panelTierOptions[1].totalPreSubsidy - bSum.panelTierOptions[2].totalPreSubsidy,
    "Building Mode Category A-B gap must reflect DCR rates (2.5 Rs/Wp > 1.0 Rs/Wp)"
  );

  // Verify Building Sample View Panel Brand Category Options table has strictly 3 columns
  document.getElementById("openSampleViewBtn").click();
  const bldgHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  const tableStart = bldgHtml.indexOf("Panel Brand Category Options (Total System Cost)");
  assert.ok(tableStart !== -1, "Building Sample View must include Panel Brand Category Options table");
  const tableSnippet = bldgHtml.slice(tableStart, tableStart + 1600);
  assert.ok(tableSnippet.includes("Category") && tableSnippet.includes("Panel Brands") && tableSnippet.includes("Total System Cost (Inc. GST)"));
  assert.ok(!tableSnippet.includes("Net Investment") && !tableSnippet.includes("Net Payable Cost"), "Category Options table must NOT include Net Investment / Net Payable Cost column");
  const sampleModal = document.getElementById("pdfSampleViewModal");
  if (sampleModal) sampleModal.style.display = "none";

  // Restore defaults
  window.appState.selectedSystemIndex = null;
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const singleTabBtn = document.getElementById("workspaceTabSingleBtn");
  if (singleTabBtn) singleTabBtn.click();

  console.log("✓ Building Mode Category A Sync & 3-Column Table verified successfully!");
}

// =========================================================================
// TEST 17: Hide Bank Details Option (UI + Single & Building Sample Views)
// =========================================================================
{
  console.log("\nTesting Hide Bank Details Option...");
  const hideBankEl = document.getElementById("hideBankDetails");
  const bankCardEl = document.getElementById("bankingDetailsCard");
  assert.ok(hideBankEl, "#hideBankDetails checkbox must exist in Proposal Export options");
  assert.ok(bankCardEl, "#bankingDetailsCard must exist in Financials & Savings");
  assert.equal(hideBankEl.checked, false, "Hide Bank Details must default to unchecked");

  // Enable Hide Bank Details
  hideBankEl.checked = true;
  hideBankEl.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(bankCardEl.style.display, "none", "Checking Hide Bank Details must hide #bankingDetailsCard in UI");

  // Single-customer Sample View must hide bank details bar & Terms C.1 bank details while keeping Payment Schedule
  document.getElementById("openSampleViewBtn").click();
  const singleHiddenHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(singleHiddenHtml.includes("Payment Schedule"), "Payment Schedule must remain visible when Hide Bank Details is checked");
  assert.ok(!singleHiddenHtml.includes("50200128113112") && !singleHiddenHtml.includes("HDFC0001115"), "Single Sample View must omit HDFC account & IFSC when Hide Bank Details is checked");
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";

  // Building Sample View must also hide bank details box & Terms C.1 bank details
  const buildingTabBtn = document.getElementById("workspaceTabBuildingBtn");
  if (buildingTabBtn) buildingTabBtn.click();
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  document.getElementById("openSampleViewBtn").click();
  const bldgHiddenHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(bldgHiddenHtml.includes("Payment Schedule"), "Building Payment Schedule must remain visible when Hide Bank Details is checked");
  assert.ok(!bldgHiddenHtml.includes("50200128113112") && !bldgHiddenHtml.includes("HDFC0001115"), "Building Sample View must omit HDFC account & IFSC when Hide Bank Details is checked");
  if (modal) modal.style.display = "none";

  // Disable Hide Bank Details and confirm restored
  const singleTabBtn = document.getElementById("workspaceTabSingleBtn");
  if (singleTabBtn) singleTabBtn.click();
  hideBankEl.checked = false;
  hideBankEl.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.notEqual(bankCardEl.style.display, "none", "Unchecking Hide Bank Details must show #bankingDetailsCard again");

  // Verify Hide DC Energy Logo toggle & AC_stamp.png URL
  const hideLogoEl = document.getElementById("hideDcLogo");
  assert.ok(hideLogoEl, "#hideDcLogo checkbox must exist in Proposal Export options");
  assert.equal(hideLogoEl.checked, false);
  document.getElementById("openSampleViewBtn").click();
  const withLogoHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(withLogoHtml.includes("DC_Energy.png"), "DC Energy logo must render in footer by default");
  assert.ok(withLogoHtml.includes("AC_stamp.png"), "Aditya Cnergy stamp URL must render below Client Acceptance");
  assert.ok(withLogoHtml.includes("DC_Stamp.png"), "Datlion Cnergy stamp must render below Client Acceptance");
  if (modal) modal.style.display = "none";

  hideLogoEl.checked = true;
  hideLogoEl.dispatchEvent(new window.Event("change", { bubbles: true }));
  document.getElementById("openSampleViewBtn").click();
  const noLogoHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(!noLogoHtml.includes("DC_Energy.png"), "DC Energy logo must be hidden when Hide DC Energy Logo is checked");
  if (modal) modal.style.display = "none";
  hideLogoEl.checked = false;
  hideLogoEl.dispatchEvent(new window.Event("change", { bubbles: true }));

  console.log("✓ Hide Bank Details & Hide DC Energy Logo options verified successfully!");
}

// =========================================================================
// TEST 18: Building Studio Full Realtime Sync on Panel Category Switch (C → A → B → C)
// =========================================================================
{
  console.log("\nTesting Building Studio Full Realtime Sync on Panel Category Switch...");
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  const buildingTabBtn = document.getElementById("workspaceTabBuildingBtn");
  if (buildingTabBtn) buildingTabBtn.click();
  const tierSelect = document.getElementById("selectedPanelCategory");

  const origTierADcr = document.getElementById("tierADcrRate").value;
  const origTierBDcr = document.getElementById("tierBDcrRate").value;
  const origTierCDcr = document.getElementById("panelDcrRate").value;

  // Baseline: Category C
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const sumC = window.appState.buildingData.summary;
  const flat0C = window.appState.buildingData.flatLedger[0];
  const grossC = flat0C.grossCost;
  const netC = flat0C.netCost;
  const pbC = flat0C.paybackYears;

  // Switch to Category A
  tierSelect.value = "A";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const sumA = window.appState.buildingData.summary;
  const flat0A = window.appState.buildingData.flatLedger[0];
  assert.equal(document.getElementById("buildingPanelRateInput").value, origTierADcr, "buildingPanelRateInput must sync to Category A DCR rate");
  assert.equal(document.getElementById("panelRate").value, origTierADcr, "panelRate must sync to Category A DCR rate");
  assert.ok(sumA.totalBuildingGrossCost > sumC.totalBuildingGrossCost, "Building total gross cost must increase for Category A");
  assert.ok(flat0A.grossCost > grossC, "Per-flat Gross (₹) must increase for Category A");
  assert.ok(flat0A.netCost > netC, "Per-flat Net Cost (₹) must increase for Category A");
  assert.ok(flat0A.paybackYears >= pbC, "Per-flat Payback must update for Category A");
  assert.equal(flat0A.grossCost - flat0A.subsidy, flat0A.netCost, "Per-flat Net Cost must equal Gross - Subsidy");
  assert.equal(sumA.panelTierOptions[0].totalPreSubsidy, sumA.totalBuildingGrossCost, "Selected Category A option must equal Building total gross cost");

  // Check DOM cells & footer & KPI ribbon & Financials summary all match Category A
  const row0 = document.querySelector('#buildingFlatsTableBody tr[data-flat-idx="0"]');
  assert.ok(row0.querySelector(".flat-cell-gross").textContent.includes(flat0A.grossCost.toLocaleString("en-IN")), "Row 0 DOM Gross cell must match flatLedger");
  assert.ok(row0.querySelector(".flat-cell-net").textContent.includes(flat0A.netCost.toLocaleString("en-IN")), "Row 0 DOM Net cell must match flatLedger");
  assert.ok(document.getElementById("footGross").textContent.includes(sumA.totalBuildingGrossCost.toLocaleString("en-IN")), "Footer Gross must match Category A");
  assert.ok(document.getElementById("footNet").textContent.includes(sumA.totalNetCost.toLocaleString("en-IN")), "Footer Net must match Category A");
  assert.ok(document.getElementById("bldgKpiCost").textContent.includes(sumA.totalBuildingGrossCost.toLocaleString("en-IN")), "KPI Cost must match Category A");
  assert.ok(document.getElementById("financialTotalCost").textContent.includes(sumA.totalBuildingGrossCost.toLocaleString("en-IN")), "Financials Total Cost must match Category A");

  // Ensure editing buildingPanelRateInput updates Category A ONLY and never clobbers Category C
  assert.equal(document.getElementById("tierBDcrRate").value, origTierBDcr, "Category B rate must NOT be clobbered");
  assert.equal(document.getElementById("panelDcrRate").value, origTierCDcr, "Category C rate must NOT be clobbered");

  // Verify Building Sample View displays Category A per-flat gross/net values
  document.getElementById("openSampleViewBtn").click();
  const bldgHtmlA = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(bldgHtmlA.includes(sumA.totalBuildingGrossCost.toLocaleString("en-IN")), "Building Sample View gross total must match Category A");
  assert.ok(bldgHtmlA.includes(flat0A.grossCost.toLocaleString("en-IN")), "Building Sample View flat 0 gross must match Category A");
  assert.ok(bldgHtmlA.includes(flat0A.netCost.toLocaleString("en-IN")), "Building Sample View flat 0 net must match Category A");
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";

  // Switch to Category B and verify strictly between C and A
  tierSelect.value = "B";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const sumB = window.appState.buildingData.summary;
  assert.ok(sumB.totalBuildingGrossCost > sumC.totalBuildingGrossCost && sumB.totalBuildingGrossCost < sumA.totalBuildingGrossCost, "Category B Building total must lie strictly between C and A");

  // Restore defaults
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  const singleTabBtn = document.getElementById("workspaceTabSingleBtn");
  if (singleTabBtn) singleTabBtn.click();

  console.log("✓ Building Studio Full Realtime Sync on Panel Category Switch verified successfully!");
}

// =========================================================================
// TEST 19: Hide Other Panel Categories Toggle & Per-Category Panel Wp Calculations
// =========================================================================
{
  console.log("\nTesting Hide Other Panel Categories & Per-Category Panel Wp Calculations...");
  const hideOtherEl = document.getElementById("hideOtherPanelCategories");
  assert.ok(hideOtherEl, "#hideOtherPanelCategories checkbox must exist in Proposal Export options");
  assert.equal(hideOtherEl.checked, false, "#hideOtherPanelCategories must default to false");

  const tierAWpEl = document.getElementById("tierAWp");
  const tierBWpEl = document.getElementById("tierBWp");
  const tierCWpEl = document.getElementById("tierCWp");
  assert.ok(tierAWpEl && tierBWpEl && tierCWpEl, "#tierAWp, #tierBWp, #tierCWp inputs must exist");
  assert.equal(tierAWpEl.value, "550");
  assert.equal(tierBWpEl.value, "550");
  assert.equal(tierCWpEl.value, "550");

  // Configure distinct panel wattages per category in single-customer mode
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  tierAWpEl.value = "630";
  tierAWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  tierBWpEl.value = "600";
  tierBWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  tierCWpEl.value = "550";
  tierCWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  assert.equal(tierAWpEl.value, "630", "Editing B/C Wp must not clobber A Wp");
  assert.equal(tierBWpEl.value, "600", "Editing A/C Wp must not clobber B Wp");

  const tierSelect = document.getElementById("selectedPanelCategory");
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("panelWp").value, "550", "Category C must use 550 Wp");
  const singleTierOptsFromC = window.appState.estimates.recommended.panelTierOptions;
  assert.equal(singleTierOptsFromC[0].panelWp, 630, "Category A option must store 630 Wp");
  assert.equal(singleTierOptsFromC[1].panelWp, 600, "Category B option must store 600 Wp");
  assert.equal(singleTierOptsFromC[2].panelWp, 550, "Category C option must store 550 Wp");
  assert.ok(singleTierOptsFromC[0].totalPreSubsidy > 0 && singleTierOptsFromC[1].totalPreSubsidy > 0);

  // Switch to Category A -> active panelWp & ratesPanelWp become 630
  tierSelect.value = "A";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("panelWp").value, "630", "Switching to Category A must update #panelWp to 630");
  assert.equal(document.getElementById("ratesPanelWp").value, "630", "Switching to Category A must update #ratesPanelWp to 630");
  const singleOptA = window.appState.estimates.recommended;
  assert.equal(singleOptA.panelTierOptions[0].isSelected, true);
  assert.equal(singleOptA.panelTierOptions[0].panelWp, 630);
  assert.equal(singleOptA.panelTierOptions[0].totalPreSubsidy, singleOptA.totalPreSubsidy, "Selected Category A total must match option total");

  // Single Sample View: Hide Other Panel Categories ON -> only Category A visible in table & warranty
  hideOtherEl.checked = true;
  hideOtherEl.dispatchEvent(new window.Event("change", { bubbles: true }));
  document.getElementById("openSampleViewBtn").click();
  const singleHiddenCatsHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(singleHiddenCatsHtml.includes("Selected Panel Brand Category:"), "Heading must switch to Selected Panel Brand Category when others hidden");
  const singleCatStart = singleHiddenCatsHtml.indexOf("Selected Panel Brand Category:");
  const singleCatSnippet = singleHiddenCatsHtml.slice(singleCatStart, singleHiddenCatsHtml.indexOf("</table>", singleCatStart) + 8);
  assert.ok(singleCatSnippet.includes("Category A (Selected)") && singleCatSnippet.includes("630 Wp"), "Selected Category A with 630 Wp must remain visible");
  assert.ok(!singleCatSnippet.includes("Category B") && !singleCatSnippet.includes("Category C"), "Category B & C must be hidden from table when Hide Other Panel Categories is checked");
  assert.ok(singleHiddenCatsHtml.includes("Cat A: Adani / Waaree / Premier / Usha"), "Warranty row must keep selected Cat A brands");
  assert.ok(!singleHiddenCatsHtml.includes("Cat B: UTL / Gautam") && !singleHiddenCatsHtml.includes("Cat C: Sova"), "Warranty row must hide Cat B & Cat C brands");
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";

  // Building Mode: verify per-category Wp exact match across table & actual category switch
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("buildingPanelWpInput").value, "550", "Building Wp must be 550 for Category C");
  const bSumFromC = window.appState.buildingData.summary;
  const predictedATotal = bSumFromC.panelTierOptions[0].totalPreSubsidy;
  const predictedAPanels = bSumFromC.panelTierOptions[0].panels;
  const predictedBTotal = bSumFromC.panelTierOptions[1].totalPreSubsidy;

  // Switch to Category A in Building Mode -> must match predicted A total & panel count EXACTLY!
  tierSelect.value = "A";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("buildingPanelWpInput").value, "630", "Building Wp must update to 630 for Category A");
  const bSumA = window.appState.buildingData.summary;
  assert.equal(bSumA.totalBuildingGrossCost, predictedATotal, "Building Category A gross cost must match Wp-adjusted table value exactly");
  assert.equal(bSumA.totalBuildingPanels, predictedAPanels, "Building Category A panel count must match Wp-adjusted table value exactly");

  // Building Sample View: Hide Other Panel Categories ON -> only Category A visible in table & warranty
  document.getElementById("openSampleViewBtn").click();
  const bldgHiddenCatsHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(bldgHiddenCatsHtml.includes("Selected Panel Brand Category"), "Building heading must switch to Selected Panel Brand Category when others hidden");
  const bldgCatStart = bldgHiddenCatsHtml.indexOf("Selected Panel Brand Category");
  const bldgCatSnippet = bldgHiddenCatsHtml.slice(bldgCatStart, bldgHiddenCatsHtml.indexOf("</table>", bldgCatStart) + 8);
  assert.ok(bldgCatSnippet.includes("Category A (Selected)") && bldgCatSnippet.includes("630 Wp"), "Building Sample View must show Category A (630 Wp)");
  assert.ok(!bldgCatSnippet.includes("Category B") && !bldgCatSnippet.includes("Category C"), "Building Sample View must hide Category B & C when checked");
  assert.ok(!bldgHiddenCatsHtml.includes("Cat B: UTL / Gautam") && !bldgHiddenCatsHtml.includes("Cat C: Sova"), "Building Warranty row must hide Cat B & Cat C brands");
  if (modal) modal.style.display = "none";

  // Switch to Category B -> must match predicted B total EXACTLY!
  tierSelect.value = "B";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(document.getElementById("buildingPanelWpInput").value, "600", "Building Wp must update to 600 for Category B");
  assert.equal(window.appState.buildingData.summary.totalBuildingGrossCost, predictedBTotal, "Building Category B gross cost must match Wp-adjusted table value exactly");

  // Restore defaults
  hideOtherEl.checked = false;
  hideOtherEl.dispatchEvent(new window.Event("change", { bubbles: true }));
  tierAWpEl.value = "550";
  tierBWpEl.value = "550";
  tierCWpEl.value = "550";
  tierAWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  tierBWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  tierCWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
  tierSelect.value = "C";
  tierSelect.dispatchEvent(new window.Event("change", { bubbles: true }));
  if (modeSingleBtn) modeSingleBtn.click();

  console.log("✓ Hide Other Panel Categories & Per-Category Panel Wp Calculations verified successfully!");
}

// =========================================================================
// TEST 20: Individual Proposal Bill Table Accuracy, Sign-Off & Terms at Bottom
// =========================================================================
{
  console.log("\nTesting Individual Proposal Bill Table, Sign-Off & Chronological Terms Order...");
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  const includeIndivEl = document.getElementById("includeIndividualSheets");
  const prevIndiv = includeIndivEl ? includeIndivEl.checked : false;
  if (includeIndivEl) includeIndivEl.checked = true;

  // Set Flat 0 to the exact reported case: 93 units, Rs 1,023 monthly bill
  const savedFlats = JSON.parse(JSON.stringify(window.appState.buildingFlats));
  window.appState.buildingFlats[0] = {
    ...window.appState.buildingFlats[0],
    flatNo: "101",
    customerName: "Test Resident",
    monthlyUnits: 93,
    monthlyBill: 1023,
    sanctionedLoad: 3,
    category: "LT-I",
    phase: "1-phase",
    kwpOverride: 2.2,
  };
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  const flat0 = window.appState.buildingData.flatLedger[0];
  assert.equal(flat0.fixedCharge, 130, "Flat 0 fixed charge must be Rs 130");
  assert.equal(flat0.energyCharge, 893, "Flat 0 variable/energy charge must be Rs 893 (1023 - 130)");
  assert.equal(flat0.monthlySavings, 893, "100% offset monthly savings must exclude mandatory Rs 130 fixed charge");
  assert.equal(flat0.postSolarBill, 130, "100% offset post-solar bill must retain mandatory Rs 130 fixed charge");

  document.getElementById("openSampleViewBtn").click();
  const pages = Array.from(document.querySelectorAll("#pdfSampleViewPages .pdf-sample-page"));
  const indivPages = pages.filter((p) => p.textContent.includes("Official Solar Proposal — Flat"));
  assert.ok(indivPages.length === window.appState.buildingData.flatLedger.length, "All individual resident sheets must render");

  // 1. Check Flat 101 bill table exact values
  const flat101Html = indivPages[0].innerHTML;
  const flat101Text = indivPages[0].textContent;
  assert.ok(flat101Text.includes("Energy & Variable Charges"), "Bill table must label Energy & Variable Charges clearly");
  assert.ok(flat101Text.includes("Rs 893"), "Energy & Variable Charges benefit must be Rs 893 (not Rs 1,023)");
  assert.ok(flat101Text.includes("Rs 130"), "Fixed Charges and post-solar Net Monthly Payable must retain Rs 130");
  assert.ok(!flat101Text.includes("Rs 593"), "Must not use hardcoded -300 energy charge hack");

  // 2. Check individual Client Acceptance & Approval on every single-page proposal
  indivPages.forEach((p, i) => {
    const txt = p.textContent;
    assert.ok(txt.includes("Client Acceptance & Approval"), `Individual sheet ${i + 1} must include Client Acceptance & Approval`);
    assert.ok(txt.includes("Resident / Client Signature"), `Individual sheet ${i + 1} must include Resident / Client Signature`);
    assert.ok(txt.includes("For Aditya Cnergy") && txt.includes("For Datlion Cnergy Pvt. Ltd."), `Individual sheet ${i + 1} must include both company stamps`);
    assert.ok(txt.includes("This is a system-generated proposal."), `Individual sheet ${i + 1} must include system-generated note`);
  });

  // 3. Check Terms & Conditions, Warranty and Details sits chronologically at the bottom (after all individual sheets)
  const lastIndivIdx = pages.findIndex((p) => p === indivPages[indivPages.length - 1]);
  const termsIdx = pages.findIndex((p) => p.textContent.includes("Terms & Conditions, Warranty and Details"));
  assert.ok(termsIdx > lastIndivIdx, `Terms & Conditions page (index ${termsIdx}) must appear AFTER last individual sheet (index ${lastIndivIdx})`);
  assert.equal(termsIdx, pages.length - 2, "Terms & Conditions must be the final 2 pages at the very bottom");
  assert.equal(Number(pages[pages.length - 1].getAttribute("data-page-index")), pages.length, "Sequential page index must end at total pages");

  // Restore state
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";
  window.appState.buildingFlats = savedFlats;
  if (includeIndivEl) includeIndivEl.checked = prevIndiv;
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();

  console.log("✓ Individual Proposal Bill Table, Sign-Off & Chronological Terms Order verified successfully!");
}

// =========================================================================
// TEST 21: Individual Single-Pager Panel/GST/Payment/Bank Details & Pre-Download Quality Check Gate
// =========================================================================
{
  console.log("\nTesting Individual Single-Pager Details & Pre-Download Quality Check Gate...");
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  const includeIndivEl = document.getElementById("includeIndividualSheets");
  const prevIndiv = includeIndivEl ? includeIndivEl.checked : false;
  if (includeIndivEl) includeIndivEl.checked = true;
  const hideBankEl = document.getElementById("hideBankDetails");
  if (hideBankEl) hideBankEl.checked = false;

  window.updateBuildingStudio({ forceSyncFromLeft: true });
  const bData = window.appState.buildingData;
  const sumFlatGross = bData.flatLedger.reduce((s, f) => s + Math.round(Number(f.grossCost) || 0), 0);
  assert.equal(
    sumFlatGross,
    bData.summary.totalBuildingGrossCost,
    "Sum of per-flat Gross (Rs) must equal Building Gross Total exactly (₹0 rounding residual)"
  );

  // Check individual single-pager content in Sample View
  document.getElementById("openSampleViewBtn").click();
  const indivPages = Array.from(document.querySelectorAll("#pdfSampleViewPages .pdf-sample-page"))
    .filter((p) => p.textContent.includes("Official Solar Proposal — Flat"));
  assert.ok(indivPages.length > 0, "Individual resident pages must render");

  const p0Text = indivPages[0].textContent;
  assert.ok(p0Text.includes("Solar Panels (Brand & Wp)"), "Individual page must show panel brand & Wp row");
  assert.ok(p0Text.includes("Wp"), "Individual page must show panel wattage");
  assert.ok(p0Text.includes("Base Value (Excl. GST)"), "Individual page must show base pre-GST value");
  assert.ok(p0Text.includes("GST (8.9% Effective Rate)"), "Individual page must show GST breakdown row");
  assert.ok(p0Text.includes("70% supply of goods @ 5% GST + 30% supply of services @ 18% GST = 8.9%"), "Individual page must show equivalent GST note");
  assert.ok(p0Text.includes("Payment Schedule (Flat"), "Individual page must show flat Payment Schedule");
  assert.ok(p0Text.includes("30% Advance") && p0Text.includes("60% After Installation") && p0Text.includes("10% After Commissioning"), "Individual page must list all 3 payment phases");

  // Every individual page must show bank details when not hidden
  indivPages.forEach((p, idx) => {
    const t = p.textContent;
    assert.ok(
      t.includes("ADITYA CNERGY") && t.includes("50200128113112") && t.includes("HDFC0001115"),
      `Individual page ${idx + 1} must display Aditya Cnergy bank details`
    );
  });

  // Hide Bank Details must hide bank details on individual pages too
  if (hideBankEl) {
    hideBankEl.checked = true;
    document.getElementById("openSampleViewBtn").click();
    const hiddenIndiv = Array.from(document.querySelectorAll("#pdfSampleViewPages .pdf-sample-page"))
      .filter((p) => p.textContent.includes("Official Solar Proposal — Flat"));
    assert.ok(!hiddenIndiv[0].textContent.includes("50200128113112"), "Bank details must hide on individual page when Hide Bank Details is checked");
    hideBankEl.checked = false;
  }

  // Test Pre-Download Quality Check Dialog Gate on Download PDF button
  document.getElementById("openSampleViewBtn").click();
  const dlBtn = document.getElementById("sampleViewDownloadPdfBtn");
  const qDialog = document.getElementById("pdfQualityCheckDialog");
  const qList = document.getElementById("pdfQualityCheckList");
  const qCb = document.getElementById("pdfQualityConfirmCheckbox");
  const qConfirmBtn = document.getElementById("pdfQualityConfirmDownloadBtn");
  const qCancelBtn = document.getElementById("pdfQualityCancelBtn");
  assert.ok(qDialog && qList && qCb && qConfirmBtn && qCancelBtn, "Quality check dialog elements must exist");

  dlBtn.click();
  assert.ok(qDialog.open || qDialog.hasAttribute("open") || qDialog.style.display === "block", "Quality check dialog must open before download");
  assert.equal(qCb.checked, false, "Confirmation checkbox must start unchecked");
  assert.equal(qConfirmBtn.disabled, true, "Confirm & Download button must stay disabled until user checks confirmation");
  const qText = qList.textContent;
  assert.ok(qText.includes("PREPARED FOR") && qText.includes("✓ PASS"), "PREPARED FOR check must pass");
  assert.ok(qText.includes("Total System Cost (Inc. GST) = Turnkey Project Value (Gross)"), "Total cost match check must appear");
  assert.ok(qText.includes("Resident-Wise Allocation: Sum(Gross) = Gross Total"), "Building resident-wise sum check must appear");
  assert.ok(!qText.includes("Mismatch:"), "All building quality checks must pass with exact match");

  // Checking confirmation enables button
  qCb.checked = true;
  qCb.dispatchEvent(new window.Event("change", { bubbles: true }));
  assert.equal(qConfirmBtn.disabled, false, "Confirm & Download button must enable after user checks confirmation");

  // Cancel closes dialog without downloading
  qCancelBtn.click();
  assert.ok(!qDialog.open && !qDialog.hasAttribute("open"), "Cancel must close quality check dialog");

  // Close sample view & restore state
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";
  if (includeIndivEl) includeIndivEl.checked = prevIndiv;
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();

  console.log("✓ Individual Single-Pager Details & Pre-Download Quality Check Gate verified successfully!");
}

// =========================================================================
// TEST 22: Required Proposal Items Highlighted Form & Hard Gate
// =========================================================================
{
  console.log("\nTesting Required Proposal Items Form Highlighting & Hard Gate...");
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  const sampleModal = document.getElementById("pdfSampleViewModal");
  const reqDialog = document.getElementById("requiredProposalFormDialog");
  const reqGrid = document.getElementById("requiredProposalFormGrid");
  const reqSubmitBtn = document.getElementById("reqFormSubmitBtn");
  const reqCancelBtn = document.getElementById("reqFormCancelBtn");
  const statusBar = document.getElementById("requiredItemsStatusBar");
  assert.ok(reqDialog && reqGrid && reqSubmitBtn && reqCancelBtn && statusBar, "Required form dialog & status bar must exist");

  if (sampleModal) sampleModal.style.display = "none";
  const origName = document.getElementById("customerName").value;
  const origUnits = document.getElementById("monthlyUnits").value;

  // Clear required items -> sidebar highlights & status bar shows missing
  document.getElementById("customerName").value = "";
  document.getElementById("monthlyUnits").value = "0";
  document.getElementById("customerName").dispatchEvent(new window.Event("input", { bubbles: true }));
  document.getElementById("monthlyUnits").dispatchEvent(new window.Event("input", { bubbles: true }));

  assert.ok(document.getElementById("customerName").closest(".field").classList.contains("req-field-missing"), "Missing Customer Name must be highlighted");
  assert.ok(document.getElementById("monthlyUnits").closest(".field").classList.contains("req-field-missing"), "Zero Avg Units must be highlighted");
  assert.ok(statusBar.classList.contains("missing"), "Status bar must reflect missing required items");

  // Attempting to make a proposal MUST be blocked and open the required form dialog
  document.getElementById("openSampleViewBtn").click();
  assert.notEqual(sampleModal.style.display, "flex", "Proposal MUST NOT open when required items are missing");
  assert.ok(reqDialog.open || reqDialog.hasAttribute("open") || reqDialog.style.display === "block", "Required form dialog must open");
  assert.ok(reqGrid.querySelector('.req-form-item-card.missing [data-req-field-id="customerName"]'), "Customer Name must be highlighted missing in dialog");
  assert.ok(reqGrid.querySelector('.req-form-item-card.missing [data-req-field-id="monthlyUnits"]'), "Avg Units must be highlighted missing in dialog");

  // Submitting while still incomplete MUST keep dialog open & block proposal
  reqSubmitBtn.click();
  assert.ok(reqDialog.open || reqDialog.hasAttribute("open") || reqDialog.style.display === "block", "Dialog must stay open if required items are still missing");
  assert.notEqual(sampleModal.style.display, "flex", "Proposal must remain blocked until form is completed");

  // Filling missing items inside the form dialog and submitting proceeds to proposal
  const modalNameInput = reqGrid.querySelector('[data-req-field-id="customerName"]');
  const modalUnitsInput = reqGrid.querySelector('[data-req-field-id="monthlyUnits"]');
  modalNameInput.value = "Verified Client";
  modalUnitsInput.value = "420";
  reqSubmitBtn.click();

  assert.ok(!reqDialog.open && !reqDialog.hasAttribute("open"), "Dialog must close after all required items are filled");
  assert.equal(document.getElementById("customerName").value, "Verified Client", "Filled Customer Name must sync back to main input");
  assert.equal(document.getElementById("monthlyUnits").value, "420", "Filled Avg Units must sync back to main input");
  assert.ok(!statusBar.classList.contains("missing"), "Status bar must turn green once all required items are filled");
  assert.equal(sampleModal.style.display, "flex", "Proposal must open automatically once required form is completed");

  // Building Mode gate check
  sampleModal.style.display = "none";
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  const origBldgName = document.getElementById("buildingNameInput").value;
  document.getElementById("buildingNameInput").value = "";
  window.updateBuildingStudio();
  document.getElementById("openSampleViewBtn").click();
  assert.ok(reqDialog.open || reqDialog.hasAttribute("open") || reqDialog.style.display === "block", "Building Mode must also gate missing required fields");
  assert.ok(reqGrid.querySelector('.req-form-item-card.missing [data-req-field-id="buildingNameInput"]'), "Building Name must be highlighted missing");
  reqCancelBtn.click();

  // Restore defaults
  document.getElementById("buildingNameInput").value = origBldgName || "Shivaji Heights Co-op Housing Society";
  window.updateBuildingStudio();
  if (modeSingleBtn) modeSingleBtn.click();
  document.getElementById("customerName").value = origName || "Rahul Sharma";
  document.getElementById("monthlyUnits").value = origUnits || "450";
  document.getElementById("customerName").dispatchEvent(new window.Event("input", { bubbles: true }));
  document.getElementById("monthlyUnits").dispatchEvent(new window.Event("input", { bubbles: true }));
  if (sampleModal) sampleModal.style.display = "none";

  console.log("✓ Required Proposal Items Form Highlighting & Hard Gate verified successfully!");
}

// =========================================================================
// TEST 23: Multi-Customer Building — Separate Individual Proposals (Single-Customer Format)
// =========================================================================
{
  console.log("\nTesting Separate Individual Proposals (Single-Customer Format) Export...");
  const sepBtn = document.getElementById("downloadSeparateProposalsBtn");
  const sepDialog = document.getElementById("separateIndividualProposalsDialog");
  const sepBody = document.getElementById("sepPropsTableBody");
  const sepDlBtn = document.getElementById("downloadSelectedSeparateProposalsBtn");
  const sepNoneBtn = document.getElementById("sepPropsSelectNoneBtn");
  const sepAllBtn = document.getElementById("sepPropsSelectAllBtn");
  assert.ok(sepBtn && sepDialog && sepBody && sepDlBtn, "Separate Individual Proposals UI elements must exist");

  // Hidden in single-customer mode
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  assert.equal(sepBtn.style.display, "none", "Separate proposals button must be hidden in Single mode");

  // Visible in multi-building mode
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  assert.equal(sepBtn.style.display, "inline-flex", "Separate proposals button must be visible in Building mode");

  // Open modal & verify all flats listed and selected by default
  sepBtn.click();
  assert.ok(sepDialog.open || sepDialog.hasAttribute("open") || sepDialog.style.display === "block", "Separate proposals modal must open");
  const ledger = window.appState.buildingData.flatLedger;
  assert.equal(sepBody.querySelectorAll("tr").length, ledger.length, "All flats must be listed in modal");
  assert.equal(sepBody.querySelectorAll(".sep-prop-cb:checked").length, ledger.length, "All flats must be checked by default");

  // Deselect all / select all
  sepNoneBtn.click();
  assert.equal(sepDlBtn.disabled, true, "Download Selected must be disabled when 0 flats selected");
  sepAllBtn.click();
  assert.equal(sepDlBtn.disabled, false, "Download Selected must be enabled when flats are selected");

  // Preview Flat 0 in Single-Customer proposal format
  const flat0 = ledger[0];
  sepBody.querySelector('.sep-prop-preview-btn[data-flat-idx="0"]').click();
  const sampleModal = document.getElementById("pdfSampleViewModal");
  assert.equal(sampleModal.style.display, "flex", "Preview must open Sample View");
  const html = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(html.includes("1. System Design Considerations &amp; Capacity Summary"), "Separate proposal must render in Single-Customer Proposal format");
  assert.ok(html.includes("Financial Quote &amp; Scope of Work"), "Separate proposal must include Single-Customer Financial Quote");
  assert.ok(!html.includes("Resident-Wise Financial Allocation &amp; Solar Ledger"), "Separate proposal must NOT render the multi-flat society ledger");
  assert.ok(html.includes(`Flat ${flat0.flatNo}`), "Separate proposal must identify the resident's flat");
  assert.ok(html.includes(flat0.grossCost.toLocaleString("en-IN")), "Separate proposal gross cost must match building ledger exactly");
  assert.ok(html.includes(flat0.subsidy.toLocaleString("en-IN")), "Separate proposal subsidy must match building ledger exactly");
  assert.ok(html.includes("50200128113112") && html.includes("HDFC0001115"), "Separate proposal must include Aditya Cnergy banking details");

  // Close & restore
  if (sampleModal) sampleModal.style.display = "none";
  if (modeSingleBtn) modeSingleBtn.click();

  console.log("✓ Separate Individual Proposals (Single-Customer Format) verified successfully!");
}

// =========================================================================
// TEST 24: Separate Individual Proposal PDF Size (<1MB), Sizing Fields & Margins
// =========================================================================
{
  console.log("\nTesting Separate Individual Proposal PDF Size, Sizing Fields & Formatting...");
  const { buildSingleCustomerEstimateForFlat } = await import("../src/multiCustomerManager.js");
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  const flat0 = window.appState.buildingData.flatLedger[0];
  const pkg = buildSingleCustomerEstimateForFlat(flat0, window.appState.buildingData, { proposalSerialNo: "DC/2026-27/PROP-TEST" });

  // 1. No undefined sizing fields
  assert.ok(Number.isFinite(pkg.option.sizing.byConsumptionKw) && pkg.option.sizing.byConsumptionKw > 0, "sizing.byConsumptionKw must be a finite positive number (no 'undefined kW')");
  assert.ok(Number.isFinite(pkg.option.sizing.byAreaKw) && pkg.option.sizing.byAreaKw > 0, "sizing.byAreaKw must be a finite positive number (no 'undefined kW')");

  // 2. Verify reportGenerator.js compression, aliases, WinAnsi safety, and warranty table cellWidth/margins
  const rgSrc = fs.readFileSync(new URL("../src/reportGenerator.js", import.meta.url), "utf8");
  assert.ok(rgSrc.includes("new jsPDF({ compress: true })"), "jsPDF must enable stream compression");
  assert.ok(!rgSrc.includes("elevated ≥ 8 ft"), "MNRE note must use ASCII >= to prevent jsPDF wide-spacing/garbling");
  assert.ok(!/[≥≤]/.test(rgSrc), "reportGenerator.js must not contain non-WinAnsi >= / <= symbols");
  assert.ok(rgSrc.includes('"dc_energy_logo", "FAST"') && rgSrc.includes('"ac_stamp_img", "FAST"') && rgSrc.includes('"dc_stamp_img", "FAST"'), "Images must use shared aliases & FAST compression to stay well below 1 MB");
  assert.ok(rgSrc.includes("0: { cellWidth: 14, halign: \"center\", fontStyle: \"bold\" }"), "Warranty table must use cellWidth (not ignored width) to fit margins");
  assert.ok(rgSrc.includes("1: { cellWidth: 40, fontStyle: \"bold\" }") && rgSrc.includes("2: { cellWidth: 76 }"), "Warranty table column widths must sum to 180 mm");
  assert.ok(!rgSrc.includes("0: { width: 15,") && !rgSrc.includes("0: { fontStyle: \"bold\", width: 80"), "No ignored 'width:' columnStyles in single-customer tables");

  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  console.log("✓ Separate Individual Proposal PDF Size, Sizing Fields & Formatting verified successfully!");
}

// =========================================================================
// TEST 25: Separate Individual Proposal Uses Selected Panel Make from Project Inputs
// =========================================================================
{
  console.log("\nTesting Separate Individual Proposal Selected Panel Make...");
  const panelMakeEl = document.getElementById("panelMake");
  const tierAWpEl = document.getElementById("tierAWp");
  const tierSelectEl = document.getElementById("selectedPanelCategory");
  const hideOtherEl = document.getElementById("hideOtherPanelCategories");
  const origMake = panelMakeEl.value;
  const origTierAWp = tierAWpEl.value;
  const origTier = tierSelectEl.value;
  const origHideOther = hideOtherEl.checked;

  try {
    const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
    if (modeMultiBtn) modeMultiBtn.click();

    tierSelectEl.value = "A";
    tierSelectEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    panelMakeEl.value = "Adani";
    panelMakeEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    // Override Category A wattage to 610 Wp after preset defaults (Adani defaults to 630 Wp)
    tierAWpEl.value = "610";
    tierAWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    hideOtherEl.checked = true;
    hideOtherEl.dispatchEvent(new window.Event("change", { bubbles: true }));

    window.updateBuildingStudio({ forceSyncFromLeft: true });
    const sepBtn = document.getElementById("downloadSeparateProposalsBtn");
    sepBtn.click();
    const previewBtn0 = document.querySelector("#sepPropsTableBody .sep-prop-preview-btn[data-flat-idx=\"0\"]");
    assert.ok(previewBtn0, "Separate proposals modal must have Preview button for Flat 0");
    previewBtn0.click();

    const htmlHidden = document.getElementById("pdfSampleViewPages").innerHTML;
    assert.ok(htmlHidden.includes("1123 × 2279 mm (610 Wp each) · Adani (610 Wp)"), "Panel Specification must show selected make Adani (610 Wp)");
    assert.ok(!htmlHidden.includes("Adani / Waaree / Premier / Usha"), "Separate individual proposal must NOT show unselected brands when Adani is selected");
    assert.ok(htmlHidden.includes("Cat A: Adani"), "Warranty table SOLAR PANELS row must show Cat A: Adani");
    const catStart = htmlHidden.indexOf("Selected Panel Brand Category:");
    const catSnippet = htmlHidden.slice(catStart, htmlHidden.indexOf("</table>", catStart) + 8);
    assert.ok(catSnippet.includes("Adani (610 Wp)"), "Selected Panel Brand Category table must show Adani (610 Wp)");

    // Also verify when hideOtherPanelCategories is false
    const modal = document.getElementById("pdfSampleViewModal");
    if (modal) modal.style.display = "none";
    hideOtherEl.checked = false;
    hideOtherEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    sepBtn.click();
    document.querySelector("#sepPropsTableBody .sep-prop-preview-btn[data-flat-idx=\"0\"]").click();
    const htmlShown = document.getElementById("pdfSampleViewPages").innerHTML;
    assert.ok(htmlShown.includes("Cat A: Adani | Cat B: UTL / Gautam | Cat C: Sova"), "With other categories shown, active Cat A must show selected make Adani only");
    if (modal) modal.style.display = "none";
  } finally {
    panelMakeEl.value = origMake;
    panelMakeEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    tierAWpEl.value = origTierAWp;
    tierAWpEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    tierSelectEl.value = origTier;
    tierSelectEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    hideOtherEl.checked = origHideOther;
    hideOtherEl.dispatchEvent(new window.Event("change", { bubbles: true }));
    const modeSingleBtn = document.getElementById("modeSingleBtn");
    if (modeSingleBtn) modeSingleBtn.click();
  }
  console.log("✓ Separate Individual Proposal Selected Panel Make verified successfully!");
}

// =========================================================================
// TEST 26: Separate Individual Proposal Panel Count, Sanctioned Load & Daily Gen/kW
// =========================================================================
{
  console.log("\nTesting Separate Individual Proposal Panel Count, Sanctioned Load & Daily Gen/kW...");
  const { buildSingleCustomerEstimateForFlat } = await import("../src/multiCustomerManager.js");
  const dailyGenEl = document.getElementById("dailyGeneration");
  const origDailyGen = dailyGenEl.value;
  const origKwpOv = window.appState.buildingFlats[0]?.kwpOverride;

  try {
    const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
    if (modeMultiBtn) modeMultiBtn.click();
    // Fix Flat 0 capacity so generation change isolates cleanly from panel auto-resize
    if (window.appState.buildingFlats[0]) {
      window.appState.buildingFlats[0].kwpOverride = 3.3;
    }

    dailyGenEl.value = "5";
    dailyGenEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    window.updateBuildingStudio({ forceSyncFromLeft: true });
    const flat5 = window.appState.buildingData.flatLedger[0];
    const pkg5 = buildSingleCustomerEstimateForFlat(flat5, window.appState.buildingData, { proposalSerialNo: "DC/2026-27/PROP-TEST" });

    assert.ok(Number.isFinite(pkg5.estimate.panelLayout.numPanels) && pkg5.estimate.panelLayout.numPanels > 0, "panelLayout.numPanels must be populated (not undefined)");
    assert.equal(pkg5.estimate.panelLayout.numPanels, flat5.panels, "panelLayout.numPanels must match flat.panels");
    assert.ok(Number.isFinite(pkg5.estimate.panelLayout.totalAreaSqft) && pkg5.estimate.panelLayout.totalAreaSqft > 0, "panelLayout.totalAreaSqft must be populated");
    assert.ok(Number.isFinite(pkg5.estimate.panelLayout.totalAreaSqm) && pkg5.estimate.panelLayout.totalAreaSqm > 0, "panelLayout.totalAreaSqm must be populated");
    assert.equal(pkg5.option.sizing.byLoadKw, flat5.sanctionedLoad, "sizing.byLoadKw must match flat.sanctionedLoad (not null/NA)");
    assert.ok(typeof pkg5.estimate.sanctionedStatus?.label === "string" && pkg5.estimate.sanctionedStatus.label.length > 0, "sanctionedStatus.label must be populated");

    // Change Daily Gen/kW in Technical Performance from 5 -> 6
    dailyGenEl.value = "6";
    dailyGenEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    window.updateBuildingStudio({ forceSyncFromLeft: true });
    const flat6 = window.appState.buildingData.flatLedger[0];
    const pkg6 = buildSingleCustomerEstimateForFlat(flat6, window.appState.buildingData, { proposalSerialNo: "DC/2026-27/PROP-TEST" });

    assert.ok(pkg6.option.dailyGeneration > pkg5.option.dailyGeneration, `Changing Daily Gen/kW 5->6 must increase dailyGeneration (${pkg5.option.dailyGeneration} -> ${pkg6.option.dailyGeneration})`);
    assert.ok(pkg6.option.monthlyGeneration > pkg5.option.monthlyGeneration, `Changing Daily Gen/kW 5->6 must increase monthlyGeneration (${pkg5.option.monthlyGeneration} -> ${pkg6.option.monthlyGeneration})`);
    assert.equal(pkg6.option.annualGeneration, pkg6.option.monthlyGeneration * 12, "annualGeneration must match monthlyGeneration * 12");
    assert.equal(pkg6.option.lifetimeGeneration, pkg6.option.annualGeneration * 25, "lifetimeGeneration must match annualGeneration * 25");
    assert.equal(pkg6.option.postSolarBillBreakdown.solarGeneration, pkg6.option.monthlyGeneration, "postSolarBillBreakdown.solarGeneration must stay in sync");
    assert.equal(pkg6.option.postSolarBillBreakdown.bankedUnits, Math.max(0, pkg6.option.monthlyGeneration - pkg6.estimate.input.monthlyUnits), "bankedUnits must stay in sync");
    assert.equal(pkg6.option.annualSavings, pkg6.option.monthlySavings * 12, "annualSavings must stay in sync");
    assert.equal(pkg6.option.lifetimeSavings, pkg6.option.annualSavings * 25, "lifetimeSavings must stay in sync");
    assert.equal(pkg6.option.sizing.byConsumptionKw, Math.round((pkg6.estimate.input.monthlyUnits / window.appState.buildingData.summary.unitsPerKwMonth) * 100) / 100, "sizing.byConsumptionKw must use live unitsPerKwMonth");

    // Verify Building Mode render() also syncs generation & lifetimeSavings onto estimates.recommended
    const bRec = window.appState.estimates.recommended;
    assert.equal(bRec.monthlyGeneration, window.appState.buildingData.summary.monthlyGenerationTotal, "Building Mode estimates.recommended.monthlyGeneration must match summary");
    assert.equal(bRec.annualGeneration, window.appState.buildingData.summary.annualGenerationTotal, "Building Mode estimates.recommended.annualGeneration must match summary");
    assert.equal(bRec.lifetimeSavings, window.appState.buildingData.summary.totalLifetimeSavings, "Building Mode estimates.recommended.lifetimeSavings must match summary");

    // Also verify Preview HTML displays real panel count, sanctioned load, and updated generation
    const sepBtn = document.getElementById("downloadSeparateProposalsBtn");
    sepBtn.click();
    document.querySelector("#sepPropsTableBody .sep-prop-preview-btn[data-flat-idx=\"0\"]").click();
    const html = document.getElementById("pdfSampleViewPages").innerHTML;
    assert.ok(!html.includes("undefined panels"), "Preview must never show 'undefined panels'");
    assert.ok(html.includes(`${flat6.panels} panels`), "Preview must show exact panel count");
    assert.ok(html.includes(`${flat6.sanctionedLoad} kW`), "Preview must show exact Sanctioned Load Limit");
    assert.ok(html.includes(`${pkg6.option.dailyGeneration} kWh`), "Preview must reflect updated Daily Solar Generation");
    const modal = document.getElementById("pdfSampleViewModal");
    if (modal) modal.style.display = "none";
  } finally {
    if (window.appState.buildingFlats[0]) {
      window.appState.buildingFlats[0].kwpOverride = origKwpOv ?? null;
    }
    dailyGenEl.value = origDailyGen;
    dailyGenEl.dispatchEvent(new window.Event("input", { bubbles: true }));
    const modeSingleBtn = document.getElementById("modeSingleBtn");
    if (modeSingleBtn) modeSingleBtn.click();
  }
  console.log("✓ Separate Individual Proposal Panel Count, Sanctioned Load & Daily Gen/kW verified successfully!");
}

// =========================================================================
// TEST 27: Partner Companies — Save, Replace Aditya Cnergy & CNERGY GROUP, Restore Default
// =========================================================================
{
  console.log("\nTesting Partner Companies Manager & Full Branding Replacement...");
  const { getProposalTermsCategories } = await import("../src/reportGenerator.js");
  const partnerSelect = document.getElementById("partnerCompanySelect");
  const manageBtn = document.getElementById("managePartnerCompaniesBtn");
  assert.ok(partnerSelect && manageBtn, "Partner selector and + Partners button must exist");
  assert.equal(document.getElementById("issuedByHeading").textContent.trim(), "CNERGY GROUP", "Default heading must be CNERGY GROUP");

  // Open dialog and add a custom partner company
  manageBtn.click();
  document.getElementById("partnerNameInput").value = "SunPeak Energy LLP";
  document.getElementById("partnerEntityTypeInput").value = "LLP";
  document.getElementById("partnerRoleInput").value = "Execution, billing & banking";
  document.getElementById("partnerGstinInput").value = "27ZZZSP9999K1Z1";
  document.getElementById("partnerAddressInput").value = "Plot 12, Baner Road, Pune 411045";
  document.getElementById("partnerEmailInput").value = "sales@sunpeak.in";
  document.getElementById("partnerPhoneInput").value = "+91 9876543210";
  document.getElementById("partnerBankNameInput").value = "ICICI";
  document.getElementById("partnerAccountHolderInput").value = "SUNPEAK ENERGY LLP";
  document.getElementById("partnerAccountNumberInput").value = "003405009988";
  document.getElementById("partnerIfscInput").value = "ICIC0000034";
  document.getElementById("partnerStampUrlInput").value = "";
  document.getElementById("partnerCompanyForm").dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
  document.getElementById("partnerDialogCloseBtn").click();

  const activePartner = window.getActivePartnerCompany();
  assert.equal(activePartner.name, "SunPeak Energy LLP");
  assert.equal(activePartner.mainHeading, "SUNPEAK ENERGY LLP");
  assert.equal(activePartner.isDefault, false);

  // Verify Proposal Issued By card & Financials Bank card updated
  assert.equal(document.getElementById("issuedByHeading").textContent.trim(), "SUNPEAK ENERGY LLP", "Issued By heading must show partner company name");
  assert.ok(document.getElementById("issuedByPartnerLine").textContent.includes("SunPeak Energy LLP"));
  assert.equal(document.getElementById("issuedByGstin").textContent.trim(), "27ZZZSP9999K1Z1");
  assert.equal(document.getElementById("issuedByAddress").textContent.trim(), "Plot 12, Baner Road, Pune 411045");
  assert.ok(document.getElementById("issuedByEmail").textContent.includes("sales@sunpeak.in"));
  assert.equal(document.getElementById("bankCardAccountHolder").textContent.trim(), "SUNPEAK ENERGY LLP");
  assert.equal(document.getElementById("bankCardBankName").textContent.trim(), "ICICI");
  assert.equal(document.getElementById("bankCardAccountNumber").textContent.trim(), "003405009988");
  assert.equal(document.getElementById("bankCardIfscCode").textContent.trim(), "ICIC0000034");

  // Verify getProposalTermsCategories replaces Aditya Cnergy / Cnergy Group / bank across B, C, D, E, F, G
  const partnerTermsText = JSON.stringify(getProposalTermsCategories({}, { partnerCompany: activePartner }));
  assert.ok(!partnerTermsText.includes("Aditya Cnergy"), "Terms must not reference Aditya Cnergy when custom partner selected");
  assert.ok(!partnerTermsText.includes("Cnergy Group"), "Terms must not reference Cnergy Group when custom partner selected");
  assert.ok(!partnerTermsText.includes("50200128113112"), "Terms must not reference Aditya Cnergy bank account");
  assert.ok(partnerTermsText.includes("SunPeak Energy LLP") && partnerTermsText.includes("003405009988"), "Terms must reference partner company and its bank details");
  assert.ok(partnerTermsText.includes("Datlion Cnergy Pvt. Ltd."), "Datlion Cnergy Pvt. Ltd. must remain for subsidies/MNRE/DISCOM");

  // Verify Single-Customer Sample PDF View
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  document.getElementById("openSampleViewBtn").click();
  const singlePartnerHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(singlePartnerHtml.includes("SUNPEAK ENERGY LLP"), "Single Sample PDF must show SUNPEAK ENERGY LLP as main heading");
  assert.ok(!singlePartnerHtml.includes("CNERGY GROUP"), "Single Sample PDF must NOT show CNERGY GROUP when custom partner selected");
  assert.ok(!singlePartnerHtml.includes("Aditya Cnergy"), "Single Sample PDF must NOT show Aditya Cnergy when custom partner selected");
  assert.ok(!singlePartnerHtml.includes("50200128113112"), "Single Sample PDF must NOT show Aditya Cnergy bank A/c");
  assert.ok(!singlePartnerHtml.includes("AC_stamp.png"), "Single Sample PDF must NOT show Aditya Cnergy stamp for custom partner");
  assert.ok(!singlePartnerHtml.includes("27ABSFM7400P1ZJ"), "Single Sample PDF must NOT show Aditya Cnergy GSTIN");
  assert.ok(singlePartnerHtml.includes("003405009988") && singlePartnerHtml.includes("ICIC0000034"), "Single Sample PDF must show partner bank details");
  assert.ok(singlePartnerHtml.includes("For SunPeak Energy LLP") && singlePartnerHtml.includes("For Datlion Cnergy Pvt. Ltd."));
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";

  // Verify Multi-Building Sample PDF View & Separate Individual Proposals inherit partner
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  document.getElementById("openSampleViewBtn").click();
  const bldgPartnerHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(bldgPartnerHtml.includes("SUNPEAK ENERGY LLP") && !bldgPartnerHtml.includes("CNERGY GROUP") && !bldgPartnerHtml.includes("Aditya Cnergy") && !bldgPartnerHtml.includes("AC_stamp.png"), "Building Sample PDF must fully switch to custom partner");
  if (modal) modal.style.display = "none";

  document.getElementById("downloadSeparateProposalsBtn").click();
  document.querySelector("#sepPropsTableBody .sep-prop-preview-btn[data-flat-idx=\"0\"]").click();
  const sepPartnerHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(sepPartnerHtml.includes("SUNPEAK ENERGY LLP") && !sepPartnerHtml.includes("CNERGY GROUP") && !sepPartnerHtml.includes("Aditya Cnergy") && !sepPartnerHtml.includes("AC_stamp.png"), "Separate Individual Proposal must fully switch to custom partner");
  if (modal) modal.style.display = "none";

  // Switch back to Aditya Cnergy default and clean up saved custom partner
  manageBtn.click();
  document.querySelector(".partner-delete-btn")?.click();
  document.getElementById("partnerDialogCloseBtn").click();
  assert.equal(document.getElementById("issuedByHeading").textContent.trim(), "CNERGY GROUP", "Deleting active partner must restore CNERGY GROUP default");
  assert.equal(document.getElementById("bankCardAccountNumber").textContent.trim(), "50200128113112", "Restoring default must restore Aditya Cnergy bank A/c");
  if (modeSingleBtn) modeSingleBtn.click();
  console.log("✓ Partner Companies Manager & Full Branding Replacement verified successfully!");
}

// =========================================================================
// TEST 28: Financials & Savings Export CSV
// =========================================================================
{
  console.log("\nTesting Financials & Savings Export CSV...");
  const btn = document.getElementById("exportFinancialsCsvBtn");
  assert.ok(btn, "#exportFinancialsCsvBtn must exist in Financials & Savings tab");
  assert.equal(typeof window.buildFinancialsCSV, "function", "window.buildFinancialsCSV must be exposed");

  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  const singleCsv = window.buildFinancialsCSV();
  assert.ok(singleCsv.startsWith('"Section","Item","Value","Notes"'), "CSV must have expected header row");
  assert.ok(singleCsv.includes("Total System Cost (Inc. GST & Margin)"), "CSV must include Total System Cost");
  assert.ok(singleCsv.includes("Govt. Subsidy") && singleCsv.includes("Net Payable Amount"), "CSV must include Subsidy & Net Payable");
  assert.ok(singleCsv.includes("Phase 1 (30% Advance)") && singleCsv.includes("Phase 2 (60% After Installation)") && singleCsv.includes("Phase 3 (10% After Commissioning)"), "CSV must include Payment Schedule");
  assert.ok(singleCsv.includes("Solar Panels") && singleCsv.includes("Transport") && singleCsv.includes("GST ("), "CSV must include full cost breakdown");
  assert.ok(singleCsv.includes("Panel Category Options"), "CSV must include Panel Category A/B/C options");
  assert.ok(singleCsv.includes("Monthly Solar Generation") && singleCsv.includes("Lifetime Savings - 25 Yrs") && singleCsv.includes("Payback Period (Years)"), "CSV must include Generation & Savings");

  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  const bldgCsv = window.buildFinancialsCSV();
  assert.ok(bldgCsv.includes("Multi-Customer Building"), "Building mode CSV must mark Multi-Customer Building mode");
  assert.ok(bldgCsv.includes(String(window.appState.buildingData.summary.totalBuildingGrossCost)), "Building CSV must match totalBuildingGrossCost");
  if (modeSingleBtn) modeSingleBtn.click();
  console.log("✓ Financials & Savings Export CSV verified successfully!");
}

// =========================================================================
// TEST 29: Proposal Show/Hide Financial Breakup with Equal Margin Distribution
// =========================================================================
{
  console.log("\nTesting Show/Hide Financial Breakup (Margin Distributed Equally)...");
  const { buildDistributedFinancialBreakup } = await import("../src/config.js");
  const toggleEl = document.getElementById("showFinancialBreakup");
  assert.ok(toggleEl, "#showFinancialBreakup toggle must exist in Proposal Export options");
  assert.equal(toggleEl.checked, false, "#showFinancialBreakup must default to unchecked (hidden)");

  // Exact equal margin distribution math check: 4 active headers, margin = 4000 (+1000 each), GST = 8.9%
  const sampleFb = buildDistributedFinancialBreakup({
    panels: 10000,
    structure: 4000,
    inverter: 3000,
    transport: 3000,
    margin: 4000,
    taxableAmount: 24000,
    gst: 2136,
    effectiveGstRate: 8.9,
  }, 26136);
  assert.equal(sampleFb.rows.length, 4, "Only non-zero headers must appear");
  assert.equal(sampleFb.rows[0].amount, 11000, "Panels must get base + equal 1000 margin share");
  assert.equal(sampleFb.rows[1].amount, 5000, "Structure must get base + equal 1000 margin share");
  assert.equal(sampleFb.rows[2].amount, 4000, "Inverter must get base + equal 1000 margin share");
  assert.equal(sampleFb.rows[3].amount, 4000, "Transport must get base + equal 1000 margin share");
  assert.equal(sampleFb.rows.reduce((s, r) => s + r.amount, 0), 24000, "Distributed headers must sum EXACTLY to taxableAmount");
  assert.equal(sampleFb.taxableAmount + sampleFb.gst, 26136, "taxableAmount + GST must equal totalGross");

  // Single Sample PDF View: hidden when unchecked, shown without separate Margin row when checked
  const modeSingleBtn = document.getElementById("modeSingleBtn");
  if (modeSingleBtn) modeSingleBtn.click();
  toggleEl.checked = false;
  document.getElementById("openSampleViewBtn").click();
  const hiddenHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(!hiddenHtml.includes("Financial Breakup (Excl. GST, Turnkey Allocation):"), "Breakup must be hidden when unchecked");
  const modal = document.getElementById("pdfSampleViewModal");
  if (modal) modal.style.display = "none";

  toggleEl.checked = true;
  document.getElementById("openSampleViewBtn").click();
  const shownHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(shownHtml.includes("Financial Breakup (Excl. GST, Turnkey Allocation):"), "Breakup must appear when checked");
  assert.ok(shownHtml.includes("Subtotal (Excl. GST)") && shownHtml.includes("Solar Panels (PV Modules)"), "Breakup must display component headers & subtotal");
  assert.ok(!shownHtml.includes(">Margin<"), "Separate Margin row must NEVER appear in proposal breakup");
  if (modal) modal.style.display = "none";

  // Building Sample PDF View
  const modeMultiBtn = document.getElementById("modeMultiBuildingBtn");
  if (modeMultiBtn) modeMultiBtn.click();
  window.updateBuildingStudio({ forceSyncFromLeft: true });
  document.getElementById("openSampleViewBtn").click();
  const bldgShownHtml = document.getElementById("pdfSampleViewPages").innerHTML;
  assert.ok(bldgShownHtml.includes("Financial Breakup (Excl. GST, Turnkey Allocation):"), "Building proposal must show distributed breakup when checked");
  if (modal) modal.style.display = "none";

  toggleEl.checked = false;
  if (modeSingleBtn) modeSingleBtn.click();
  console.log("✓ Show/Hide Financial Breakup (Margin Distributed Equally) verified successfully!");
}

console.log("\nALL END-TO-END WORKSPACE & AUTO-CALCULATION TESTS PASSED! 🚀🎉");
