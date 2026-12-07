// Business-impact sources. The CRM is a placeholder that lists the config it
// will need; until then, deals are logged by hand.

import type { Source } from './core';

export const crm: Source = {
  id: 'crm',
  name: 'CRM: DevRel-touched leads and deals',
  category: 'business',
  placeholder:
    'No CRM access yet. Ask for read access (HubSpot or Salesforce) or a monthly report of leads and deals with a DevRel touchpoint. Until then, log deals in data/manual/sales-flagged-deals.csv.',
  env: [
    { name: 'CRM_PROVIDER', help: 'hubspot or salesforce' },
    { name: 'HUBSPOT_ACCESS_TOKEN', help: 'HubSpot private app token with read-only CRM scopes' },
    { name: 'SALESFORCE_INSTANCE_URL', help: 'e.g. https://yourcompany.my.salesforce.com' },
    { name: 'SALESFORCE_ACCESS_TOKEN', help: 'Read-only API token' },
  ],
};

const business: Source[] = [crm];
export default business;
