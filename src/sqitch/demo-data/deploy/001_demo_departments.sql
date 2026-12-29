-- Deploy ideal-demo:001_demo_departments to pg
-- requires: ideal:002_seed

-- Sample review departments for demos and the e2e suites: the four ITS
-- teams KCLS's Technology Innovation Workflow names, and two of the
-- prototype's. No members: membership names real users, which a site
-- adds in IdeaL's admin (the e2e fixtures add their own).

BEGIN;

INSERT INTO ideal.department (name, description) VALUES
    ('ITS Infrastructure', 'Servers, networks and the systems underneath everything else.'),
    ('ITS Business Applications', 'Staff-facing business systems and their integrations.'),
    ('ITS Client Technology Services', 'Public and staff computers, devices and the help desk.'),
    ('ITS Cybersecurity', 'Security review, risk and compliance.'),
    ('Programs & Outreach', 'Library programs and community outreach.'),
    ('Facilities & Operations', 'Buildings, logistics and operations.')
ON CONFLICT DO NOTHING;

COMMIT;
