# A self-hosted runner for the "Nearby places data" build

The **Nearby places data** workflow (`.github/workflows/nearby-data.yml`)
builds the local copy of OpenStreetMap's eating places that
"Find it near you" reads. By default it runs on GitHub-hosted machines.
This document describes the **optional** alternative: a dedicated
self-hosted runner, chosen per run with the workflow's `runner` input.

> **You probably do not need one.** The time limit was hit because
> Geofabrik serves each download at about 1-2 MB/s, so one machine
> needs ~12 hours for the ~85 GB world (run 48454008900: 62 of 151
> regions in 5.5 hours). The workflow now downloads in parallel shards
> on ten GitHub-hosted machines, which should take one to two hours.
> A self-hosted runner does **not** download faster — Geofabrik's speed
> per download is the limit — and one runner works through the shards
> one after another (~12 hours, within its 24-hour limit per shard).
> Use it only if GitHub-hosted runs are not possible.
>
> GitHub Codespaces are not suitable either: a codespace stops after at
> most four hours without user input, whatever is running inside it.

> **Status:** the workflow supports a self-hosted runner. No runner is
> registered by this repository; registering one is a manual step for
> the repository owner, described below.

> **Relation to an earlier decision.** `docs/HORIZON-0-DESIGN-PROPOSAL.md`
> §C.5 closed the idea of running *CI* on a self-hosted machine, and
> above all on the production VPS. This is narrower: one manually
> started data job, on a machine that is **not** the VPS. Do not
> register this runner on the VPS.

## What the runner does, and what it does not

- It runs **only** the workflow's *filter* jobs (download Geofabrik
  extracts one region at a time, filter them with `osmium tags-filter`,
  upload the filtered shard) and its *build* job (join the shards, build
  `eateries.bin` + `index.json`, upload them as a workflow artifact).
  The small *plan* job always runs on GitHub-hosted machines.
- It **never** receives the server's SSH secrets. The *deploy* job, the
  only job that uses `HOSTINGER_*` secrets, always runs on a
  GitHub-hosted machine and copies the artifact to the server from
  there.
- The build job's token is read-only (`permissions: contents: read`).
- It never uses `sudo`. The "Free disk space" step that deletes system
  directories runs only on GitHub-hosted machines
  (`if: runner.environment == 'github-hosted'`).

## Requirements

| | |
|---|---|
| **Labels** | `self-hosted`, `linux`, `x64`, **`nearby-data`** — all four. The job asks for all of them; the custom `nearby-data` label is what keeps other jobs off this machine. |
| **OS / architecture** | Linux, x86-64. An Ubuntu 22.04/24.04 VM, or a dedicated Ubuntu distro under WSL2, both work. |
| **Disk** | **At least 25 GB free** in the runner's work directory. The job refuses to start below 20 GB. Peak use: the largest single region (Africa, about 7 GB) + the filtered regions so far (a few GB) + the output (about 1 GB). The job deletes all of it at the end. |
| **Memory** | 8 GB or more. The builder holds every place in memory before writing (several million rows). |
| **Time** | Each filter shard may take up to 24 hours on a self-hosted runner. With one runner the ten shards run one after another: expect ~12 hours for the world, mostly downloading. |
| **Software** | `osmium` (package `osmium-tool`), `python3` with `venv` (package `python3-venv`), `curl`, `tar`, `sha256sum` (coreutils). The job checks for each and stops with a clear error if one is missing. It installs the Python `osmium` package itself, into a temporary virtual environment. |
| **Network (outbound HTTPS)** | `download.geofabrik.de` (about 85 GB per whole-world build, one region at a time); `pypi.org` and `files.pythonhosted.org` (the Python `osmium` package); GitHub: `github.com`, `api.github.com`, `*.actions.githubusercontent.com`, `codeload.github.com`, `results-receiver.actions.githubusercontent.com`, `*.blob.core.windows.net` (artifacts and logs). See GitHub's list of runner communication requirements for the current set. No inbound ports are needed. |

On Ubuntu, the prerequisites, installed once by an administrator:

```bash
sudo apt-get update
sudo apt-get install -y osmium-tool python3-venv curl
```

## Security — read before registering

This repository is **public**. GitHub's own guidance is not to use
self-hosted runners with public repositories, because a pull request
from anyone could change a workflow to run its own code on that
machine. If a runner is used anyway, keep its exposure as small as
possible:

1. **Dedicated machine or VM, dedicated user.** Not a machine with
   personal files, SSH keys, password stores, other agents' state or
   access to production. On a shared PC, use a separate VM or a separate
   WSL distro that holds nothing else. Run the runner as an unprivileged
   user with no `sudo`.
2. **Online only while you need it.** Prefer an **ephemeral** runner
   (`--ephemeral`): it takes exactly one job and then removes itself.
   Do not install it as an always-on service. Start it, start the
   workflow, let it finish.
3. **Only this workflow, only from trusted people.** Never add the
   `nearby-data` label to any other workflow. A self-hosted run starts
   only by hand (`workflow_dispatch`, which needs write access to the
   repository); the monthly scheduled run always uses GitHub-hosted
   machines and never this runner. Keep **Settings → Actions → General → "Require approval
   for all outside collaborators"** switched on, so a fork's pull
   request cannot run workflows without the owner's approval. Do not
   approve a workflow run from a pull request while this runner is
   online.
4. **No secrets on the runner.** Do not put tokens, `.env` files or SSH
   keys on it. The build needs none; the deploy job runs elsewhere.
5. **Read the run's log.** A run that touches anything outside its work
   directory, or reaches hosts other than those above, is not this
   workflow.

## Registering the runner (manual, by the repository owner)

Nothing here is automated, and no registration token belongs in the
repository.

1. On the runner machine, as the dedicated user, install the
   prerequisites above.
2. In GitHub: **Settings → Actions → Runners → New self-hosted runner**.
   Choose **Linux** and **x64**. GitHub shows the download and
   `config.sh` commands with a short-lived registration token.
3. Run the download commands it shows. When configuring, add the custom
   label and make it ephemeral:

   ```bash
   ./config.sh --url https://github.com/consciousclarity/gustalerecetas \
     --token <token shown by GitHub> \
     --labels nearby-data --ephemeral --unattended
   ```

   (`self-hosted`, `linux` and `x64` are added automatically.)
4. Start it in the foreground: `./run.sh`. It shows **Listening for
   Jobs**, and appears as *Idle* under Settings → Actions → Runners.
5. In GitHub: **Actions → Nearby places data → Run workflow**, choose
   **runner = self-hosted**. Start with a test build
   (`regions` = `monaco liechtenstein`, deploy unticked) before a
   whole-world build.
6. The ephemeral runner removes itself after the job. For the next
   build, repeat from step 2 with a new token.

To remove a non-ephemeral runner: stop it, then `./config.sh remove
--token <removal token from the runner's page in GitHub>`.

## If something goes wrong

- **The job waits "for a runner"**: no online runner has all four
  labels. Check the runner is running and idle, and has `nearby-data`.
- **"less than 20 GB free"**: free space in the runner's work
  directory, or move the runner to a larger disk.
- **"missing on this runner: …"**: install the named packages (see
  Requirements).
- **A slow run**: the log prints one line per region with its time
  (`[n/total] region: seconds`), so the slow region is easy to find.
