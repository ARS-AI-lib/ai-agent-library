# The 58 SDLC processes

Process id → name · stage, what the process is, and the use cases that belong to it. Answer only with ids and use cases listed here.
Numbered ids (e.g. `10.1`) are written as the id; the processes without a number use their name as the id.

## 1.1 Feasibility Study · Initiation

Business units (BU) turn a requirement idea into a high-level feature proposal to judge feasibility before any work is funded. Owner: Business (BU), with PO advice. Inputs: requirement idea, research results from 1.2, existing system flows. Output: Feature Proposal Template (PPT) with high-level requirement, feasibility, financial projection, registered to the Roadmap (NEXT) or Platform team. Key activities: write high-level requirement (name, background, objective, user needs, business rationale); add research and system impact/integration diagram; PO validates feasibility; revise; register the proposal. ศึกษาความเป็นไปได้ ข้อเสนอฟีเจอร์ Use cases: System Impact & Diagram Assistant.

**Use cases:** System Impact & Diagram Assistant

## 1.2 Deep Research & Benchmark · Initiation

BU researches the market and benchmarks competitors to support a high-level requirement and its financial projection. Owner: Business (BU). Inputs: draft high-level requirement, product/feature names. Output: research results (user needs, competitor analysis, user journey draft with existing screens, revenue/financial projection) fed back into the proposal in 1.1. Key activities: user-needs research; competitor analysis; draft user journey from existing screens; financial projection (customers, transactions, revenue); review and incorporate results. วิจัยตลาด เปรียบเทียบคู่แข่ง Use cases: Business Research Support Tool; User Screen Generator; Financial Projection Support Tool.

**Use cases:** Business Research Support Tool | User Screen Generator | Financial Projection Support Tool

## 1.3 Proposal and TOR · Initiation

Procurement process to find, evaluate and contract a vendor for a project. Owner: Procurement team (Infinitas Sourcing and Procurement, KTB Procurement) with BU and Legal. Inputs: high-level requirements, budget. Outputs: qualified vendor list, RFP, vendor proposal evaluation, meeting minutes, contract and accepted deliverables. Key activities: vendor sourcing and qualification; BU refines vendor list; send RFP; validate vendor proposals against requirements; negotiation meetings and MoM; write and send contract with Legal; BU accepts deliverables. จัดซื้อจัดจ้าง ผู้ขาย สัญญา Use cases: Vendor Proposal Compliance Validator; Vendor Sourcing & Qualification Assistant; Contract Validator Assistant; Contract Monitoring Assistant.

**Use cases:** Vendor Proposal Compliance Validator | Vendor Sourcing & Qualification Assistant | Contract Validator Assistant | Contract Monitoring Assistant

## 1.4 Legal & Compliance · Initiation

Legal and Compliance review of requirements so the product meets regulation (including Bank of Thailand verification where needed). Owner: Legal & Compliance, with BU or PO. Inputs: requirement document, user journey, regulatory forms. Outputs: reviewed and revised requirements, change summary, required forms, approvals. Key activities: BU/PO lists requirement gaps; schedule review sessions with Legal & Compliance; Legal gives guidance; revise requirements and review change summary; prepare forms; BOT approval when applicable; re-review on major change. กฎหมาย กำกับดูแล ข้อกำหนดกฎระเบียบ Use cases: Requirement Change Navigator.

**Use cases:** Requirement Change Navigator

## 1.5 Requirement Exploration · Initiation

Product Owner (PO) explores a requirement in depth to define the problem and scope. Owner: PO. Inputs: high-level requirement, pain points collected from stakeholders. Outputs: finalized high-level requirements, problem statement, success criteria, draft screens, high-level user journey and scope. Key activities: collect extra details and pain points; define problem statement and success measures; initial feasibility of functional design; draft screens and journey; review and revise with stakeholders; requirement summary sessions to confirm scope. สำรวจความต้องการ

**Use cases:** none listed

## 1.6 Project Initiation & Resource Planning · Initiation

Project initiation: prioritize proposals, approve through the Project Committee (PC), and plan delivery resources. Owner: Project Review Committee, BU Lead, Platform Lead. Inputs: registered proposals, effort and ROI estimates. Outputs: prioritized initiatives, proposal deck, PC decision and minutes, approved proposal with delivery team. Key activities: Platform/Roadmap team estimate effort and ROI; BU Lead prioritizes; prepare proposal document; PC reviews agenda and documents; handle Not Approved with revision and resubmit; submit approved proposal. คณะกรรมการโครงการ จัดลำดับความสำคัญ Use cases: PC Document Control Assistant.

**Use cases:** PC Document Control Assistant

## 2.1 Requirement Gathering · Discovery

PO and BA gather detailed requirements after the high-level requirement is accepted. Owner: PO and BA. Inputs: high-level requirement and user journey, Legal and compliance feedback. Outputs: detailed requirement document and refined end-to-end user journey, open issues, timeline agreed with legacy teams when impacted. Key activities: schedule requirement gathering sessions; review user journey with Legal and stakeholders; BA collects PO feedback and revises; track open issues; align legacy system timeline. รวบรวมความต้องการ Use cases: Requirement Refiner Assistant; Open Issue Tracker.

**Use cases:** Requirement Refiner Assistant | Open Issue Tracker

## 2.2 High-level User Story Development · Discovery

BA turns detailed requirements into epics and user stories in the work-tracking platform. Owner: BA (BA Lead reviews), PO reviews. Inputs: requirement documents, end-to-end user journey, design inputs. Outputs: reviewed epics and user stories ready for the PO and design team. Key activities: upload requirements; prompt User Story & Epic Generator; BA reviews and revises output; BA Lead reviews stories; assign to PO for feedback; revise and notify PO; track story changes. เขียน user story epic Use cases: User Story & Epic Generator; User Story Change Tracker; User Story Curator.

**Use cases:** User Story & Epic Generator | User Story Change Tracker | User Story Curator

## 3.1 User Experience Research · Design

UX researcher plans and runs user research to inform the design. Owner: UX/UI (UX Researcher), requested by PO/BU. Inputs: research questions, requirement, past research. Outputs: research plan and scope, research results, insight report, input into user journey and design. Key activities: PO/BU submit questions; check existing insights in the research repository; plan, scope and timeline; conduct research; review results with PO; incorporate into design. วิจัยผู้ใช้ UX Research Use cases: Research Insight Centralization; Research Insight Analyzer; Research Report Generator; Research Prep Assistant.

**Use cases:** Research Insight Centralization | Research Insight Analyzer | Research Report Generator | Research Prep Assistant

## 3.2 User Journey Design · Design

UX/UI designs the end-to-end user journey from requirements and plans the design timeline. Owner: UX/UI. Inputs: requirement ideas, business objectives, requirement documents. Outputs: agreed design timeline, user journey and initial user flow. Key activities: plan overall timeline with PO; identify needed design deliverables; clarification sessions on requirements; create initial user journey; revise from feedback and research. เส้นทางผู้ใช้ User Journey Use cases: Initial User Journey Creation.

**Use cases:** Initial User Journey Creation

## 3.3 User Interface Design (Low-fi) · Design

UX/UI creates low-fidelity design (wireframes) from finalized user stories. Owner: UX/UI. Inputs: finalized user stories, user journey, research input. Outputs: reviewed low-fi design and draft copy. Key activities: check design input readiness; mock up screens and draft copy; incorporate research and feedback; facilitate low-fidelity review sessions with stakeholders. ออกแบบ wireframe low-fi Use cases: Design Input Readiness; Draft Copy Assistant.

**Use cases:** Design Input Readiness | Draft Copy Assistant

## 4.1 High-level Design · Design

Tech and squad leads create the high-level design (HLA) and assess system impacts. Owner: Tech / Squad Lead. Inputs: user stories, design inputs, existing system design. Outputs: impact and gap analysis, first draft high-level architecture, updated design, designs presented in Pre-EA and FinOps. Key activities: analyze gaps and impacts of the design; draft HLA from human inputs; update design when requirements change; schedule and present in Pre-EA and FinOps reviews. ออกแบบระบบระดับสูง สถาปัตยกรรม Use cases: System Design Gap & Impacts Analyzer; System Design Initiator; System Design Updater.

**Use cases:** System Design Gap & Impacts Analyzer | System Design Initiator | System Design Updater

## 4.2 Effort Estimation · Design

Squad lead and developers estimate effort for the designed system. Owner: Squad Lead / Developer. Inputs: high-level design, user stories, system design inventory. Outputs: effort estimate per epic or component, consolidated estimates used for planning and ROI. Key activities: inventory the impacted system components; consolidate designs; estimate effort per component; review estimates with estimators and squad leads. ประเมินเวลาและแรงงาน Effort Estimation Use cases: System Design Inventory Consolidator; System Design Estimator.

**Use cases:** System Design Inventory Consolidator | System Design Estimator

## 5.1 Data Insight & Analysis · Design

Data team analyzes data to support a new product or feature. Owner: Data team, requested by BU/PO. Inputs: feature request, customer group and profile questions, available data. Outputs: data specification, analysis and recommendations presented to BU/PO. Key activities: BU/PO requests a session; discuss and gather data needs; retrieve data when available; analyze and prepare recommendations; review session and answer questions; iterate if more analysis is needed. วิเคราะห์ข้อมูล data insight Use cases: Data Specification Assistant; Data Analytics Assistant.

**Use cases:** Data Specification Assistant | Data Analytics Assistant

## 6.1 Ideation & Planning · Build

PM/DM plans the project and starts delivery: estimate, resource, timeline, kickoff and sprint planning. Owner: PM / DM (with Platform Lead). Inputs: requirements and epics, effort estimates, team capacity. Outputs: project plan and timeline, stakeholder directory, resource plan, JO deck, environment requests, first sprint plan. Key activities: receive requirement; technical effort estimation per epic; assess resource capacity; discuss with squad; align timeline and approach; request environments from DevOps; sprint planning. วางแผนโครงการ Use cases: JO Deck Generator; Project Stakeholder Directory Assistant; Detailed Project Timeline Assistant.

**Use cases:** JO Deck Generator | Project Stakeholder Directory Assistant | Detailed Project Timeline Assistant

## 6.2 Project Governance · Build

PM/DM governs the project during delivery: status, risk, minutes and change requests. Owner: PM / DM. Inputs: project timeline, meeting discussions, change request (CR) tickets. Outputs: minutes of meeting, risk and timeline-change checks, CR decisions communicated. Key activities: run governance meetings and generate MoM; detect timeline changes and validate risk; BA/team assess CR impact; PM evaluates CR by impact on scope, time and cost; approve or reject and communicate. กำกับดูแลโครงการ change request Use cases: MoM Generator; Timeline Change Detector and Risk Validation.

**Use cases:** MoM Generator | Timeline Change Detector and Risk Validation

## 7.1 Detailed User Story Development · Build

BA prepares detailed user stories for development and sprint commitment. Owner: BA with Squad / Tech Lead. Inputs: user stories, business and functional design. Outputs: ready and committed user stories broken into tasks, supporting design summary. Key activities: backlog refinement; check user story readiness each sprint; squad lead finalizes committed stories; break stories into tasks; BA supports presentations during development. รายละเอียด user story ก่อน sprint Use cases: User Story Readiness; Business and Functional Design Summarizer.

**Use cases:** User Story Readiness | Business and Functional Design Summarizer

## 7.2 Development Support · Build

BA supports developers during build by answering questions on stories and copywriting. Owner: BA. Inputs: developer questions about user stories, copy, UI. Outputs: answers, clarified or corrected sources, scenarios and supporting materials, MoM. Key activities: answer story and copywriting questions (assisted by the User Story Curator and UXW when available); handle gaps; prepare UX screens and scenarios for reviews; document MoM; raise UI inconsistencies. สนับสนุนทีม dev

**Use cases:** none listed

## 7.3 Test Support · Build

BA supports the test team during testing by clarifying requirements and defects. Owner: BA. Inputs: tester questions on user stories and copy, defects. Outputs: answers, defect cause checks (wrong requirement version or real defect), updated source inputs, critical defect alert. Key activities: answer user story and copywriting questions; confirm defect cause; handle additional gaps; update source inputs for AI assistants; follow 11.2 defect steps. สนับสนุนทีมเทสต์ Use cases: Critical Defect Alert.

**Use cases:** Critical Defect Alert

## 7.4 Deployment Support · Build

BA supports the deployment by preparing release scope information. Owner: BA (BA Lead, Backend Lead, PM as PIC). Inputs: delivered stories and release scope. Outputs: release scope summary sent to stakeholders, assignments for deployment support. Key activities: PIC prepares release inputs; Release Scope Summarizer generates the summary; PIC reviews and sends; BA Lead assigns people to support deployment. สนับสนุนการ deploy สรุป release scope Use cases: Release Scope Summarizer.

**Use cases:** Release Scope Summarizer

## 8.1 User Interface Design (Hi-fi) · Build

UX/UI creates high-fidelity UI design using the design system, reviewed and signed off. Owner: UX/UI. Inputs: low-fi design, user stories, design system, research results. Outputs: signed-off Hi-fi wireframes and design system updates. Key activities: build Hi-fi from low-fi; check design quality; revise from developer feedback and validation research; cross-team feedback and review workshops; finalize and request PO sign-off. ออกแบบ UI hi-fi design system Use cases: Design System Updates; Hi-Fi Design Quality Check; Cross-Team Feedback Management.

**Use cases:** Design System Updates | Hi-Fi Design Quality Check | Cross-Team Feedback Management

## 8.2 Copywriting · Build

UX Writer creates the style guide and product copywriting. Owner: UX/UI (UX Writer). Inputs: requirements, designs, existing style guide. Outputs: UXW style guide and signed-off copywriting handed to developers. Key activities: create or align the style guide; gather copy requirements; estimate scope and effort; write copy; track changes; review and finalize with stakeholders; sign-off and hand over. งานเขียนข้อความ copywriting UX writing Use cases: UXW Style Guide Creation; UXW Scope & Effort Estimation; UXW Style Guide Alignment; UXW Change Tracker Assistant.

**Use cases:** UXW Style Guide Creation | UXW Scope & Effort Estimation | UXW Style Guide Alignment | UXW Change Tracker Assistant

## 9.1 Detailed Design · Build

Developers and tech leads produce the detailed technical design before coding. Owner: Developer (Tech/Squad Lead). Inputs: high-level design, user stories, Hi-fi design. Outputs: detailed design of entities (data model) and APIs, ready for development. Key activities: analyze requirements and impacts; design entities and database; design API contracts and flows; review detailed design with team and architects; update when requirements change. ออกแบบรายละเอียด API entity Use cases: Entity Detailed Designer; API Detailed Designer.

**Use cases:** Entity Detailed Designer | API Detailed Designer

## 10.1 Development · Build

Developers write, build, integrate and deploy code per the detailed design. Owner: Developer, with Senior Dev / Dev Lead review. Inputs: design specifications, user stories. Outputs: committed and merged code, integration-tested build deployed to the test environment. Key activities: estimate tasks; set up local environment for new microservices or tech stack; code and build locally; commit and raise merge request; senior review and merge; integration test and fix; deploy and notify QA. เขียนโค้ด พัฒนา Use cases: Assist Write Code Build Locally.

**Use cases:** Assist Write Code Build Locally

## 10.2 Unit Test · Build

Developers create and run unit tests for the code they write. Owner: Developer. Inputs: new code, function or module under development. Outputs: unit test cases, assertions, test data and mocks, run results and coverage. Key activities: write unit test cases; write assertions; configure test data and mock objects; run unit tests in IDE or CLI; analyze failures and stack traces; measure code coverage. เขียนยูนิตเทสต์

**Use cases:** none listed

## 10.3 Code Review · Build

Reviewing pull requests and merged code for quality. Owner: Developer (reviewer, senior dev). Inputs: pull request, JIRA acceptance criteria, CI results. Outputs: review decision and comments, quality gate check. Key activities: review PR and acceptance criteria; analyze change impact and risk; detailed code review of logic and boundaries; check test coverage; check style and maintainability; check CI build, automated tests, SonarQube gate, container image. ตรวจโค้ด code review Use cases: Assisted Code Review; Assisted Senior Code Review.

**Use cases:** Assisted Code Review | Assisted Senior Code Review

## 10.4 Test Support · Build

Developers support the test team during testing cycles. Owner: Developer. Inputs: test kick-off plan, issue tickets, defects. Outputs: test data state setup and teardown, defect fixes with unit tests, artifacts (builds, automation) and inquiry support. Key activities: attend kick-off and daily defect triage; plan support and key contact; handle error-handling or ad-hoc test data; clarify defects with testers; fix code and add unit tests; provide build artifacts. สนับสนุนการทดสอบ แก้ defect Use cases: Test Data Setup and Teardown Scripts; Root Cause Analysis and Fix Suggestion for Defects.

**Use cases:** Test Data Setup and Teardown Scripts | Root Cause Analysis and Fix Suggestion for Defects

## 11.1 Test Approach · Test

Test Management team defines the test approach and scope for a project. Owner: Test Management team. Inputs: project scope, objectives, timeline, system landscape, stakeholder list. Outputs: test strategy, testing levels, functional and non-functional scope, entry and exit criteria, defect management workflow. Key activities: confirm scope and quality targets; review landscape and integrations; identify test stakeholders; define SIT/UAT/regression objectives; define test strategy; define quality gates and severity model. กลยุทธ์การทดสอบ test approach Use cases: Document Change Detection; Test Scope Definition and Validation.

**Use cases:** Document Change Detection | Test Scope Definition and Validation

## 11.2 Test Case Development · Test

Test Management team designs test cases from requirements. Owner: Test Management team. Inputs: business requirements, user stories, designs, business rules. Outputs: test conditions and test cases mapped back to requirements, clarification records. Key activities: consolidate requirement inputs; find gaps and ambiguities; confirm readiness with BA/PO; derive atomic test conditions (functional, negative, boundary, UI); map to requirements for traceability; build and review test cases. เขียน test case Use cases: Knowledge Base Agent (Test Management); Test Case Generation & Fulfillment; Change Impact & Re-work Minimization.

**Use cases:** Knowledge Base Agent (Test Management) | Test Case Generation & Fulfillment | Change Impact & Re-work Minimization

## 11.3 Defect Management · Test

Test team manages defects found during testing. Owner: Test Management team. Inputs: test execution results, evidence (screenshots, logs, API traces). Outputs: logged and validated defects with severity, priority, owner and traceability, duplicate checks. Key activities: identify and document defects with reproduction steps; attach evidence; log in defect tracker; review for completeness; classify defect vs requirement gap; assess severity and priority; confirm ownership; detect duplicates. จัดการ defect บั๊ก Use cases: Defect Triage & Quality Validator; Duplicate & Related Defect Detector; Defect Severity and Priority Assessment.

**Use cases:** Defect Triage & Quality Validator | Duplicate & Related Defect Detector | Defect Severity and Priority Assessment

## 12.1 SIT Test Data Preparation · Test

SIT team prepares test data for System Integration Testing. Owner: SIT Team. Inputs: SIT test cases and scenarios, integrated system landscape, environments. Outputs: SIT test data registered centrally with traceability to test cases, version history, archive after SIT. Key activities: analyze data needs; create or load data and setup scripts; validate data consistency across integrated systems; resolve data issues; register in the central repository; monitor validity and expiry; update on requirement change. เตรียมข้อมูลทดสอบ SIT Use cases: Centralized Document Assistant; Test Data Access Assistant; Test Data Validator; Self-service test data creation.

**Use cases:** Centralized Document Assistant | Test Data Access Assistant | Test Data Validator | Self-service test data creation

## 12.2 SIT Test Execution · Test

SIT team executes integration and cross-system test cases. Owner: SIT Team. Inputs: SIT test cases, SIT test data, deployed build in SIT. Outputs: execution results (pass, fail, blocked), logged defects, daily triage, progress reports, retest and regression results. Key activities: run end-to-end integration tests; capture results; log and triage defects daily; track progress, aging and blockers; deploy fixes; retest and run regression. ทดสอบ SIT Use cases: Test Execution Optimizer; Test Artifact Synchronization; Progress Advisor; Daily Summary & Progress Report.

**Use cases:** Test Execution Optimizer | Test Artifact Synchronization | Progress Advisor | Daily Summary & Progress Report

## 13.1 UAT Test Data Preparation · Test

UAT team prepares business-oriented test data and user accounts for User Acceptance Testing. Owner: UAT Team. Inputs: business workflows, UAT scenarios and test cases, UAT environment. Outputs: UAT test data and roles registered with reference IDs and traceability to scenarios. Key activities: analyze business workflows and real-life scenarios; prepare data setup instructions; create or load data and accounts; verify access and propagation across systems; resolve data issues; monitor validity and expiry. เตรียมข้อมูลทดสอบ UAT Use cases: Self-service test data creation; Test Data Generator; Test Data Access Assistant; Test Data Validator; Centralized Document Assistant.

**Use cases:** Self-service test data creation | Test Data Generator | Test Data Access Assistant | Test Data Validator | Centralized Document Assistant

## 13.2 UAT Test Execution · Test

UAT team and business users execute User Acceptance Testing. Owner: UAT Team. Inputs: UAT scenarios, test data, build deployed in UAT. Outputs: UAT results, logged defects, daily triage, progress reports, retest and regression results, sign-off input. Key activities: execute UAT scenarios; log and classify issues; daily triage on business impact; track progress and risks; fixes deployed and retested; targeted or full regression. ทดสอบ UAT Use cases: Test Execution Optimizer; Progress Advisor; Daily Summary & Progress Report.

**Use cases:** Test Execution Optimizer | Progress Advisor | Daily Summary & Progress Report

## 14.1 Runbook Development · Deployment

Deployment lead builds the deployment runbook with every team involved. Owner: Squad / Developer Lead (Deployment Lead). Inputs: deployment requirements from each system, platform and team, rollback scripts. Outputs: reviewed runbook with steps, time estimates, timeline with buffer, dependencies, roles and rollback plan. Key activities: start 1-2 weeks before deployment; schedule runbook meeting; collect requirements; teams input runbook steps; estimate durations; sequence and assign roles; review. สร้าง runbook สำหรับ deploy Use cases: Runbook Items Initiator; Runbook Reviewer.

**Use cases:** Runbook Items Initiator | Runbook Reviewer

## 14.4 CAB Document & Presentation · Deployment

Prepare the change ticket and CAB (Change Advisory Board) presentation for deployment approval. Owner: Deployment (PM / DM, Dev, BA). Inputs: release documents, runbook, test results, change details. Outputs: CAB document and change ticket registered in ServiceNow, confirmed deployment schedule. Key activities: upload release documents; generate ticket and CAB content with the assistant; PM/DM reviews and revises; register in ServiceNow; present to CAB; communicate the schedule; repeat CAB for incident fixes. เอกสาร CAB change ticket Use cases: Change Ticket & CAB Preparation Assistant.

**Use cases:** Change Ticket & CAB Preparation Assistant

## 14.2A IVT Test Case Development · Deployment

Create IVT (Installation Verification Test) cases that prove a deployment installed correctly. Owner: Developer / Deployment / Platform Lead. Inputs: runbook steps, release scope. Outputs: non-destructive IVT test cases: environment readiness, startup and availability, smoke tests, configuration checks, integration connectivity. Key activities: ensure cases are non-destructive; map runbook steps to IVT; write startup and availability cases; document business smoke tests; add configuration and connectivity checks. ทดสอบหลังติดตั้ง IVT Use cases: IVT Test Case Auto-Generator.

**Use cases:** IVT Test Case Auto-Generator

## 14.2B PVT Test Case Development · Deployment

PO prepares PVT (Production Verification Test) cases to verify the release in production. Owner: PO (depends on the project). Inputs: UAT test cases, release scope, user information. Outputs: finalized PVT test cases in the designated spreadsheet, list of PVT executors, rollback PVT. Key activities: reuse UAT cases and release scope; generate PVT cases; keep duration within the deployment window; add cases for external users; revise from feedback; reference previous version as rollback PVT. ทดสอบ production PVT Use cases: PVT Test Case Generator.

**Use cases:** PVT Test Case Generator

## 14.3A IVT Test Case Execution · Deployment

Execute IVT after installation and report results. Owner: Developer / Deployment / Platform Lead (testers). Inputs: IVT test cases, runbook, installed environment. Outputs: pass/fail results with evidence, defects, progress reports to QA Lead. Key activities: check installation status from the runbook; run each IVT step; compare actual and expected results; capture evidence; open defects on failure; log time and report progress. รัน IVT หลังติดตั้ง Use cases: IVT Test Execution Assistant, Logger & Progress Reporter.

**Use cases:** IVT Test Execution Assistant, Logger & Progress Reporter

## 14.3B PVT Test Case Execution · Deployment

Execute PVT in production during the deployment window. Owner: PO (depends on the project), PVT executors, PM/DM. Inputs: PVT test cases, executor list, deployed release. Outputs: PVT results and evidence on a central recording page, defect handling, Go/No-Go summary. Key activities: notify executors; create central test recording page; execute PVT cases; handle defects during execution; log results and evidence; PM summarizes; trigger rollback on No-Go. รัน PVT ใน production

**Use cases:** none listed

## CI_CD Pipeline Development · Build

Design and implement continuous integration and continuous deployment pipelines for automation. Build stage, run by DevOps/platform engineers. Inputs: application repo and build/deploy requirements. Output: automated build, test and deploy pipelines. พัฒนา pipeline CI/CD

**Use cases:** none listed

## Capacity Monitoring · Post Development

Continuously monitor system resource utilization (CPU, memory, storage, network) and track growth trends after go-live. Post Development stage, run by operations/platform teams. Output: utilization dashboards, alerts and trend data feeding capacity planning. ตรวจสอบการใช้ทรัพยากรระบบ

**Use cases:** none listed

## Capacity Planning · Post Development

Forecast future capacity needs and plan infrastructure scaling to support business growth. Post Development stage, run by platform and operations teams. Inputs: capacity monitoring trends, business growth plans. Output: scaling and capacity plan. วางแผนขีดความสามารถของระบบ

**Use cases:** none listed

## Data Development · Build

Develop database schemas, data models, ETL processes and data transformation logic. Build stage, run by data engineers and developers. Inputs: data requirements and design. Output: working schemas, ETL jobs and data models. พัฒนาข้อมูล ETL

**Use cases:** none listed

## Data Requirement Gathering · Design

Identify and document data requirements, schemas, integration points and data flow specifications. Design stage, run by data analysts and BA. Output: data requirement and data flow documents. รวบรวมความต้องการด้านข้อมูล

**Use cases:** none listed

## Data Test Support · Build

Support data validation, data quality testing and data migration testing. Build stage, run by data and test teams. Output: validated data, data quality and migration test results. สนับสนุนการทดสอบข้อมูล

**Use cases:** none listed

## E2E Monitoring · Post Development

End-to-end transaction and user experience monitoring across all system components and services after go-live. Post Development stage, run by operations/SRE. Output: transaction traces, health dashboards and alerts. ตรวจสอบแบบ end-to-end

**Use cases:** none listed

## Environment Provisioning · Build

Set up and configure development, staging and production environments with required infrastructure. Build stage, run by DevOps/platform teams. Output: ready environments and infrastructure. จัดเตรียม environment

**Use cases:** none listed

## FinOps · Post Development

Optimize cloud and IT infrastructure costs through monitoring, allocation and resource efficiency management. Post Development stage, run by platform and finance-aware engineering teams. Output: cost reports and optimization actions. บริหารต้นทุน cloud

**Use cases:** none listed

## Incident Management · Post Development

Detect, respond to and resolve system incidents with defined severity levels and escalation procedures. Post Development stage, run by operations/support teams. Output: restored service, incident records and escalations. จัดการเหตุการณ์ incident

**Use cases:** none listed

## NFR Gathering · Build

Collect and document Non-Functional Requirements: performance, security, scalability and availability. Build stage, run by architects, BA and tech leads. Output: documented NFRs used for design and testing. รวบรวม NFR

**Use cases:** none listed

## Penetration Test Execution · Build

Conduct authorized penetration testing to evaluate system security posture. Build stage, run by security testers. Inputs: pentest scenarios and scope. Output: raw vulnerability findings. ทดสอบเจาะระบบ

**Use cases:** none listed

## Penetration Test Report · Build

Document penetration test findings, risk assessments and remediation recommendations. Build stage, run by security testers. Output: pentest report with risk ratings and fixes. รายงานผล penetration test

**Use cases:** none listed

## Penetration Test Scenario Development · Build

Design realistic security attack scenarios and test cases to identify vulnerabilities. Build stage, run by security testers. Output: pentest scenarios and test cases. ออกแบบสถานการณ์ pentest

**Use cases:** none listed

## Performance Test Execution · Build

Execute load and stress testing to validate system performance against requirements. Build stage, run by performance test engineers. Inputs: performance scripts and NFRs. Output: performance test results and bottleneck findings. รันทดสอบประสิทธิภาพ

**Use cases:** none listed

## Performance Test Scripting · Build

Create automated test scripts to simulate realistic user loads and transactions. Build stage, run by performance test engineers. Output: load and transaction scripts. เขียนสคริปต์ทดสอบประสิทธิภาพ

**Use cases:** none listed

## Problem Management · Post Development

Investigate root causes of recurring incidents and implement permanent solutions to prevent recurrence. Post Development stage, run by operations and engineering teams. Output: root cause analysis and permanent fixes. จัดการปัญหา หาสาเหตุราก

**Use cases:** none listed

## Self Repairing · Post Development

Implement automated recovery mechanisms and self-healing capabilities to restore system functionality. Post Development stage, run by SRE/platform teams. Output: automated recovery and self-healing routines. ระบบซ่อมแซมตัวเอง

**Use cases:** none listed
