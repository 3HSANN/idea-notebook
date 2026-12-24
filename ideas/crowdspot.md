---
title: CrowdSpot
summary: Explainable deepfake detection. It says whether an image is fake and shows why.
tags: [ML, AI, Vision, Hackathon]
status: done
---

## What it is

A deepfake detection platform built by a team of four at the Innovate X Hackathon, hosted by TDRA and AUS. It placed 3rd overall.

## How it works

- An XceptionNet CNN and a gradient boosting ensemble score the image
- pHash fingerprinting recognises images it has already seen
- The result comes with an explanation, not only a score
