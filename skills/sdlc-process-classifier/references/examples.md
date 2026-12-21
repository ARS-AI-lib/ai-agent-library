# Worked examples (from the company library, checked by a person)

Use these to calibrate. The reason is always one sentence about what the item *does*.

## Software-delivery work → `sdlc`

| Item | Answer | Why |
|---|---|---|
| Frontend React Code Generator (generates and reviews React code) | 10.1 Development (90%) + 10.3 Code Review (80%) · UC *Assist Write Code Build Locally* | Writes and reviews application code. |
| qa-ba-review (reviews test cases against requirements) | 11.2 Test Case Development (90%) · UC *Test Case Generation & Fulfillment* | Produces/reviews test cases from requirements. |
| jira-requirement-helper (drafts user stories) | 2.2 High-level User Story Development (95%) · UC *User Story & Epic Generator* | Turns requirements into user stories. |
| Release Note Writer | 7.4 Deployment Support (85%) · UC *Release Scope Summarizer* | Summarises what ships in a release. |
| k6-loadtest-report | Performance Test Execution (90%) | Analyses load-test results. |
| UX Writer skill (screen text for a mobile app) | 8.2 Copywriting (95%) · UC *UXW Style Guide Alignment* | Writes the text that appears on app screens. |
| api-doc-generator | 9.1 Detailed Design (85%) · UC *API Detailed Designer* | Produces API documentation from code for the design record. |

## Not software-delivery work → `not_sdlc`

| Item | Work type | Why |
|---|---|---|
| Conversational banking transfer agent (customers move money by chat) | Core bank | It is the bank's customer-facing product, even though a development team built it. |
| VD/DE: Payslip (extracts fields from payslips) | Lending & Credit | Document extraction for credit work, not building software. |
| Call Summary Agent (summarises customer calls for audit) | Other | Contact-centre operation. |
| นกรู้ – Suggest (next-question suggestions in an investment chat) | Investment | A customer-facing investment feature. |
| Team-Mood-Check (mood survey in Teams) | People Development | Team wellbeing, not delivery of software. |

## Be careful with these patterns

- **Writing / content tools.** In scope for **8.2 Copywriting** only when they write text *inside the product screens*
  (labels, buttons, error messages). Rewriting a report, a financial summary or general prose for people is business
  content → `not_sdlc` (work type Other / Requirements & Product) or `unsure`. A generic "make text sound human" tool
  → `unsure`; a person decides.
- **Chat / virtual-assistant agents** that serve customers or staff are products or operations, not delivery work.
  Only the tools used to *build or test* such assistants (test data, prompt/flow design for a project) are SDLC.
- **Data / document extraction** for credit, investment or support → `not_sdlc`. The same technique used to create
  test data or check test inputs → 12.1 / 13.1.
- **Project helpers** (timeline planner, meeting-minutes writer, activity tracker) → 6.1 / 6.2 when they serve a
  software project; a general team or people tool → `not_sdlc` (Project & Delivery / People Development).
- **A skill about using a tool** (Figma, Jira, Confluence) → pick the process of the *job it supports* (3.x design,
  2.x stories), not the tool.
- **Security guidance chatbots** answering general questions → `unsure` unless they work inside a specific delivery
  step (e.g. security design review of a project).
