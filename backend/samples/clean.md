---
name: weekly-sales-summary
description: "Use when an n8n Agent or MCP client needs a short weekly sales summary from CRM deal data the user provides. Do not use for forecasting, pipeline cleanup or single-deal questions."
---

# Weekly Sales Summary

## Inputs
- A list of closed deals for one week, each with amount, owner and close date.

## Steps
1. Group the deals by owner.
2. Total the amount per owner and overall.
3. Call out the top deal and any owner with no closed deals.

## Output
Return a Markdown table (owner, deals, total) followed by three bullet highlights.
