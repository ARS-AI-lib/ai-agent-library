// Work types for "Not in SDLC" answers. Mirrors CATEGORY_GROUPS (Business & Product
// + Support Functions) in src/lib/approveAreas.js; verify-sdlc-suggest.cjs fails on drift.
'use strict';
const WORK_TYPE_GROUPS = [
  { group: 'Business & Product', items: ['Investment', 'Lending & Credit', 'NEXT', 'เป๋าตัง, เป๋าตุง, ถุงเงิน', 'CLICX', 'Core bank'] },
  { group: 'Support Functions', items: ['Requirements & Product', 'Project & Delivery', 'Compliance & Governance', 'Resource Planning', 'People Development', 'Financial', 'Procurement'] },
];
const WORK_TYPES = [...WORK_TYPE_GROUPS.flatMap((g) => g.items), 'Other'];
module.exports = { WORK_TYPE_GROUPS, WORK_TYPES };
