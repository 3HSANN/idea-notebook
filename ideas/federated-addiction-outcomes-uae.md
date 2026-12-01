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
3. **Simulated UAE-like site:** resample a small subset (a few hundred records) to match the patient profile published in the National Rehabilitation Centre (Abu Dhabi) cohort papers.
4. **Compare:**
   - UAE-like site training alone (baseline)
   - Plain federated learning across all sites (FedAvg)
   - Federated learning plus local fine-tuning (personalization) at the UAE-like site
5. **Privacy:** add differential privacy and chart accuracy against privacy strength.
6. **Explain:** use SHAP to compare which factors drive dropout globally and at the UAE-like site.

## Scope

- In: a proof of concept on public data, with a simulated UAE-like site
- In: a clear comparison between training alone, federated, and federated plus personalized
- Out: claiming real UAE results (the UAE site is simulated, so say so)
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

## Roadmap

- [ ] Download TEDS-D and read its codebook
- [ ] Build a plain, centralized dropout model as a reference
- [ ] Build the UAE-like subset from the NRC cohort statistics
- [ ] Simulate clinics by state and run FedAvg with Flower
- [ ] Add local fine-tuning at the UAE-like site
- [ ] Add differential privacy and chart the trade-off
- [ ] SHAP comparison, global vs UAE-like site
- [ ] Write it up and find a faculty sponsor
