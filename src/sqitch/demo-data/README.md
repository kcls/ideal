# IdeaL demo data

A separate sqitch project (`%project=ideal-demo`): sample review
departments. It depends on `ideal:002_seed`, so it deploys after the core
project and reverts before it. A real installation skips it and creates
its own departments in IdeaL's admin.

    ./scripts/manage-database.sh deploy-demo | revert-demo | status-demo
