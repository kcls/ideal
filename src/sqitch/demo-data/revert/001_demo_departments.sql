-- Revert ideal-demo:001_demo_departments from pg

-- Fails, as it should, once ideas have been routed to these departments.

BEGIN;

DELETE FROM ideal.department
 WHERE name IN ('ITS Infrastructure', 'ITS Business Applications',
                'ITS Client Technology Services', 'ITS Cybersecurity',
                'Programs & Outreach', 'Facilities & Operations');

COMMIT;
