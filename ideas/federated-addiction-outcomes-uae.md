---
title: Privacy-first addiction treatment prediction for the UAE
summary: Use federated learning to predict who is likely to drop out of addiction treatment, for a data-poor region like the UAE, without any clinic sharing patient records.
tags: [ML, AI, Health, Privacy, UAE]
status: seed
---

## Why this is interesting

Two problems block AI for addiction care in the UAE, and they make each other worse:

1. **Too little local data.** Research from the region says data on substance use in the Arabian Peninsula is limited. A model trained only on UAE data would be weak.
2. **The data that exists can't move.** Addiction records are extremely sensitive, legally and socially, so no hospital will send them to a central server or a cloud model.

Federated learning solves both. The model travels to each clinic, trains there, and only the learned weights come back. The raw patient records never leave. A small, data-poor site can then benefit from what was learned at much larger sites.

## What we are predicting

**At the moment someone is admitted to treatment, will they complete it, or drop out?**

- **Input:** what is known at admission, such as age, sex, education, employment, living situation, primary substance, how often they use, age they started, how they were referred, and previous treatment episodes.
- **Output:** the probability that this person drops out before finishing treatment.
- **Label:** the "reason for discharge" field in the US TEDS-D dataset (completed, dropped out, terminated by the facility, transferred, and so on). For a first version, collapse it to *completed* vs *dropped out*.

**Why dropout:** treatment usually works if people stay in it. Leaving early is one of the biggest predictors of relapse and overdose. If a clinic knows on day one that a patient is at high risk of leaving, it can act early with more check-ins, a peer mentor, family involvement, or help with practical barriers like work and transport. The model's output is a **risk flag that helps staff decide who needs extra support**. It is not a diagnosis.

Possible later targets: drug use at discharge compared with admission, or how long someone stays in treatment.

## The experiment

1. **"World" data:** US TEDS-D, public, millions of treatment discharges.
2. **Simulated clinics:** split TEDS by state and treat each state as a separate hospital. The states differ, which gives realistic domain shift.
3. **Two simulated UAE-like sites:** resample small subsets (a few hundred records each) to match published patient profiles:
   - **Abu Dhabi site:** National Rehabilitation Centre (NRC) cohort studies
   - **Dubai site:** 2025 clinical study in *Adiktologie* on patients at a Dubai rehabilitation center
   - Use the papers' actual demographic and substance tables, not summaries.
4. **Compare, tested on each UAE-like site:**
   - The site training alone (baseline)
   - The two UAE-like sites federated together, without the US sites
   - Plain federated learning across all sites (FedAvg)
   - Federated learning plus local fine-tuning (personalization) at each UAE-like site
5. **Privacy:** add differential privacy and chart accuracy against privacy strength.
6. **Explain:** use SHAP to compare which factors drive dropout globally and at the UAE-like sites.

### How federated learning works here

All sites train at the same time. A central server sends the same model to every site, each site trains it on its own data, and only the updated weights go back. The server averages them (FedAvg), sends the improved model out again, and this repeats for several rounds. No patient record ever leaves a site.

## Scope

- In: a proof of concept on public data, with two simulated UAE-like sites (Dubai and Abu Dhabi)
- In: a clear comparison between training alone, federated, and federated plus personalized
- Out: claiming real UAE results (the UAE sites are simulated, so say so)
- Later: pitch it to a professor, the NRC, or the Masar Wellness recovery platform for access to real data, with ethics (IRB) approval

## Stack

- Python, PyTorch or scikit-learn
- Flower (federated learning)
- Opacus (differential privacy)
- SHAP (explanations)
- Proxmox home server: run each simulated clinic in its own container

## Open questions

- How small can the UAE-like site be before federated learning clearly beats training alone?
- How well does a US-trained model transfer to a population with different substances and demographics?
- How much accuracy does differential privacy cost at useful privacy levels?
- Is the dropout model fair across groups (age, sex, substance)?
- Do the two UAE-like sites gain more from each other or from the large US sites?

## Is this a research gap?

Partly. ML for predicting addiction treatment outcomes exists, and federated learning has been used for opioid use disorder across US health systems. What seems missing is the combination: federated learning plus personalization to help a small, data-poor, culturally different population, and anything ML-based for addiction in the UAE or Gulf. Gulf addiction research is mostly descriptive statistics. Confirm with a proper literature search before pitching.

## Where it could go (startup angle)

Federated learning itself can't be patented (it's a published, public method), and the addiction market alone is tiny (a handful of centers). The bigger idea: **private, on-prem federated AI infrastructure for UAE healthcare**, so hospitals can train models together on any condition without sharing patient data. Addiction is the first use case and the proof that it works.

Order: research, results, paper, pilot with a center, then a startup. Credibility comes first.

## Roadmap

**Phase 0: before finals end (light touch)**
- [ ] Pitch the idea to a lab instructor and ask who should supervise it and what to build first
- [ ] Mention it to a potential faculty supervisor
- [ ] One-hour literature check on Google Scholar to confirm the gap
- [ ] Download TEDS-D, its codebook, and the full NRC and Dubai papers; install Python, scikit-learn, Flower, SHAP

**Phase 1: winter break, week 1 (learn and baseline)**
- [ ] Quick ML refresher (Kaggle Learn Intro to ML, Flower tutorial)
- [ ] Clean TEDS-D and define the label: completed vs dropped out
- [ ] Centralized reference model (logistic regression, XGBoost)

**Phase 2: winter break, weeks 2-3 (the experiment)**
- [ ] Build the Dubai and Abu Dhabi UAE-like sites
- [ ] Train each site alone
- [ ] Simulate clinics by state and run FedAvg with Flower
- [ ] Fine-tune at each UAE-like site
- [ ] One clear comparison chart plus SHAP plots (the most important step)
- [ ] Bonus: differential privacy

**Phase 3: winter break, week 4 (package it)**
- [ ] 2-4 page summary: problem, method, results, limitations, next steps
- [ ] Clean code on GitHub with a README

**Phase 4: start of Spring (get support)**
- [ ] Show results to the lab instructor for feedback
- [ ] Ask a faculty member to supervise it as independent research; ask about course credit, the CEN undergraduate research grant, and ethics review
- [ ] Find a psychology co-advisor for the clinical side

**Phase 5: with a supervisor**
- [ ] arXiv preprint (first-time submitters need an endorsement from an established arXiv author; a supervisor can endorse or co-author)
- [ ] Approach a UAE rehabilitation center about real data, with ethics approval
- [ ] Student conference or workshop paper
