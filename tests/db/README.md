# Database pgTAP tests

* Tests use <https://pgtap.org/> and run with `pg_prove`.
* Every test creates the data it needs and ends with a ROLLBACK, leaving
  the database as it was found. Pinned ids start at 990001, clear of
  anything the app or the fixtures create.
* `schema_tests.sql` pins the schema's table list: a sqitch change that
  adds or drops a table updates it.

Run with odo's shared script, from anywhere in this checkout. Connection
details resolve from the secret named in `service-map.yaml` (`database:`,
the cluster's `ideal-api` secret); PG\* environment variables act as
overrides.

```
$ODO_HOME/scripts/run-db-tests.sh

# OR

VERBOSE=1 $ODO_HOME/scripts/run-db-tests.sh
```

The script runs `CREATE EXTENSION IF NOT EXISTS pgtap`. pgTAP is not a
trusted extension, so on a new database a superuser creates it once.
