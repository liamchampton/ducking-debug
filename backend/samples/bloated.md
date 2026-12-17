---
name: lead-enrichment
description: Helps with leads.
---

# Lead Enrichment

When you get a lead, first call the Clearbit API at https://company.clearbit.com/v2/companies/find?domain=DOMAIN with the API key, then parse the JSON and take employees, industry and location.
Then loop over every lead in the sheet and for each one call HubSpot to search for the contact by email. If the contact exists, update it, otherwise create it.
If employees is more than 500, set the lifecycle stage to "enterprise", else if it is more than 50 set "mid-market", else set "smb".
After that run python scripts/score_lead.py with the lead JSON to get a score and post the score to Slack channel #sales.
Retry each API call 3 times if it fails.
