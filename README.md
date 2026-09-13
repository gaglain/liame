# Campaign Companion

📦 BRIEF LOVABLE — Plateforme Emailing + CRM Ultimate

🎯 Objectif

Créer un RPM SaaS tout-en-un qui combine :

Email marketing (Brevo, Mailjet, Mailchimp)

Vérification d’emails (Emailable, Bouncer)

Prospection multicanal (Lemlist)

CRM intégré

AI Agent pour générer des campagnes entières

Lead Database (650M+ contacts)

Auto-clean mensuel automatique

Score de qualité par contact (0–100)

Credits sans expiration

🧠 Fonctionnalités principales

Email Verifier : syntaxe, DNS, SMTP, spam traps, score 0-100, bulk + API

Deliverability Hub : inbox test, warm-up auto, SPF/DKIM/DMARC, blacklist, heatmap inbox/spam

Campaign Builder : drag-and-drop, templates, segmentation, A/B testing, scheduling

Sequence Engine : email + LinkedIn + phone + SMS, personnalisation images/vidéos/LP, unified inbox

Rate Limiter : queue Redis, throttling par domaine, retry intelligent, batch 1000 emails

Analytics : opens, clicks, heatmaps clics, bounces, unsubscribes, dashboard temps réel

CRM : contacts, entreprises, deals, activités, tags, sync HubSpot/Salesforce, API + webhooks

AI Agent : génération campagne complète (sujet, corps, CTA), optimisation A/B, landing pages, images perso

Lead Database : recherche 650M+ contacts, enrichment, export CSV, credits

Auto-clean Scheduler : vérif mensuelle auto, suppression invalide, rapport qualité

Credit System : verification/enrichment/send/AI, pas d’expiration, tracking + alerts

🛠️ Stack technique

Backend : Python FastAPI (ou Node.js)

Frontend : React + Tailwind

DB : PostgreSQL + Redis (queue + cache)

Email : SMTP + API (Mailgun/SES)

AI : GPT-4/Claude + RAG

Hosting : AWS/GCP multi-region

Monitoring : Datadog + Sentry

📦 Modules à développer (RPM)

Email Verifier Module

Deliverability Hub

Campaign Builder

Sequence Engine

Rate Limiter & Batcher

Analytics Dashboard

CRM Core

API & Webhooks

AI Agent Module

Lead Database Module

Auto-clean Scheduler

Credit System

🚀 Roadmap

MVP (J+60) : Verifier + Campaign + Rate limiting + Credit System

V2 (J+90) : Deliverability + Warmup + Auto-clean

V3 (J+120) : Sequence Engine + CRM + AI Agent

V4 (J+150) : Lead Database + Heatmaps + Multicanal

📋 Livrables attendus

Spécifications techniques détaillées

Schéma d’architecture microservices

Maquettes UI/UX (Figma)

Code MVP + tests

Documentation API (OpenAPI)

Dashboard admin + user

💡 Fonctionnalités différenciantes

AI Agent pour générer campagnes entières en < 5 min

Lead Database 650M+ contacts intégrée

Auto-clean mensuel automatique (30 min max utilisateur)

Score de qualité 0-100 par contact

Credits qui n’expirent jamais

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/56df98b0-1109-45e1-b0b7-1a2732e15314).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
