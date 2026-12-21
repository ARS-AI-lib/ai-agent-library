---
name: sdlc-process-classifier
description: Decide whether an AI agent or skill belongs to the software development life cycle (SDLC) and, if it does, which of the 58 SDLC processes (and use case) it supports; if it does not, say so and name the type of work (lending, investment, support function...). Use it when someone registers or reviews an Agent/Skill, asks "which SDLC process is this", "is this an SDLC item", "จำแนก/จัดกลุ่ม SDLC process", "แนะนำ SDLC process", "ไม่ได้อยู่ใน SDLC ใช่ไหม", or hands over a list of agents/skills to map to SDLC processes. Works from the item's name, type, description, role, input, output and any process already chosen. Never invents a process, use case or work type.
---

# SDLC process classifier

Classifies one agent/skill (or a list of them) against the company's SDLC process catalog and gives a **suggestion**
that a person confirms. It never changes any system by itself.

## Inputs (use whatever the user gives; ask only if the description is missing entirely)

name · type (Agent / Skill / Workflow) · description · related role · input · output · category / approve area (if known) ·
the SDLC process already chosen (if any).

If only a name is given and it says nothing about the work, answer `unsure` and ask for a one-line description.

## Method — answer these questions IN ORDER

1. **Is it software-delivery work?** Building, designing, testing, delivering or running software (requirements, user
   stories, UX/UI, design, code, review, test cases, test data, deployment, release notes, runbooks, monitoring,
   incident handling). Work that *uses* software but whose job is to do the business's own work (answering customers,
   reading a payslip, credit analysis, investment advice, HR surveys) is **not** SDLC.
2. **If yes → which process?** Pick the best fitting process, **at most 2**, from
   [references/processes.md](references/processes.md). Read the cards of the 2–3 most likely candidates before deciding —
   do not decide from the process names alone. Add a **use case** only if one listed under that same process fits.
3. **If no → `not_sdlc`.** Choose the work type from [references/work-types.md](references/work-types.md) (or `Other`)
   and give a one-sentence reason. Not every item needs an SDLC process; that is a normal answer, not a failure.
4. **If it looks like software work but no process fits clearly → `unsure`.** Say what is missing. Never force a fit.
5. **If a process is already chosen**, say whether it fits (`currentFits` true/false) and why; otherwise leave it null.

## Rules

- **Evidence order:** name > description > related role > input/output. Category and approve area are context, not proof:
  an agent built by a development team (area "Development") can still be a customer-facing banking product
  → `not_sdlc`.
- **Only values from the references.** Never invent a process id, use case or work type. A use case must belong to the
  first process you chose.
- **Confidence is a percent from 0 to 100** (85 means 85%), never a 0–10 score. Give it per process. Below 60 → answer
  `unsure` instead of guessing; drop a **second** process that is below 60 (keep only the first).
- Give each reason as **one short sentence** that cites the evidence (what the item actually does).
- Answer in the user's language (Thai or English); keep process ids, names and use cases exactly as in the references.
- Tricky cases are in [references/examples.md](references/examples.md) — read it when the item is about writing/content,
  chat/virtual-assistant agents, data/document extraction, or general-purpose helper tools.

## Output

For one item, a short block:

```
Verdict: sdlc | not_sdlc | unsure
Process: 10.1 Development (90%) [+ 10.3 Code Review (80%)]      ← sdlc only, max 2
Use case: Assist Write Code Build Locally                        ← optional, from that process only
Work type: Lending & Credit                                      ← not_sdlc only
Fits current choice: yes/no/—                                    ← only if a process was already chosen
Reason: one sentence.
```

Write `—` in any cell that does not apply (Process/Use case/Work type for rows of the other verdicts). Leave **Use case** as `—`
when none of the use cases listed under the chosen process fits clearly; do not stretch one to fill the cell.

For a list of items, one table with the columns **Item | Verdict | Process (confidence) | Use case | Work type | Reason**,
then a one-line summary of the counts and which rows a person should look at (low confidence, `unsure`, or where the
category/area point the other way).

Finish by saying this is a suggestion for a person to confirm.
