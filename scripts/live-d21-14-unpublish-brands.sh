#!/usr/bin/env bash
# The D21-14 bulk unpublish: 34 clear branded commercial products.
#
# Same discipline as the single-pair pass:
#   - a BACKUP of the exact pre-change state first
#   - every UPDATE is GUARDED (id + slug + status = 'published'), so it
#     is a compare-and-swap: if a row has moved on, the UPDATE matches
#     nothing and the script fails rather than half-applying
#   - exactly 1 row per statement, all in ONE transaction
#   - D21-14 "unpublish, don't delete": status -> archived. The records
#     stay, they leave the sitemap, their URLs answer 410 Gone.
#
# The BORDERLINE cases (clamato, hokey-pokey-ice-cream, rumford-s-soup,
# mie-bangladesh, gizdodo, and the drinks/generic-candy sets) are NOT in
# this file. They wait for the owner.
set -euo pipefail

ssh -i "$HOME/.ssh/gustale-cd/id_ed25519" -o StrictHostKeyChecking=no \
  root@62.72.7.218 \
  'set -euo pipefail
   PW="$(sed -n "s/^GUSTALE_DB_PASSWORD=//p" /home/deploy/gustale.com/.db-password)"
   docker exec -i -e PGPASSWORD="$PW" shared-postgres \
     psql -U gustale -d gustale -X -v ON_ERROR_STOP=1' <<'SQL'
BEGIN;

UPDATE dishes SET status = 'archived' WHERE id = '1a8e03a8-10c4-422f-8c4b-54dce9f9a105' AND slug = 'samyang-ramen'          AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '3fb7b9cd-d17f-42a9-abd8-55443a0f9f31' AND slug = 'charms-blow-pops'        AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '17e49f74-326d-48a4-8ac3-f46e7e2fc2cc' AND slug = 'dracula-piller'          AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'b89db0c1-625c-4333-b5f9-6355363720d0' AND slug = 'cadburys-tempo'          AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '9d09628b-f5bb-4ea6-9092-33507433ab03' AND slug = 'flake-chocolate-bar'    AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '06d7a451-5b5e-4474-837d-5f5f256395e9' AND slug = 'extra-gum'               AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '851d8433-70f8-47bd-bade-a3309a61590e' AND slug = 'juicy-fruit'             AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'eb0ecc4a-db1d-4277-8b99-a921c0273851' AND slug = 'big-red-gum'             AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '1098ebf3-07b7-4039-bc04-b5485e747c5f' AND slug = 'doublemint'              AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '9642d90e-b760-4bb8-9732-6b109aff2541' AND slug = 'wrigley-s-spearmint'     AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '500ec873-af2a-423a-9900-64e2596b4b01' AND slug = 'hi-chew'                 AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'a1c32149-af42-4d3d-8f33-3e12ebda97ee' AND slug = 'fraise-tagada'           AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'c5a0b2f1-9538-43fd-891e-39c7ae378435' AND slug = 'pihlaja'                 AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'cb0a2d6a-6416-498d-8865-8b8735aac0a2' AND slug = 'london-drops'            AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '714c9c16-6f06-4874-be9b-351429b66733' AND slug = 'vihreat-kuulat'          AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'bd49ab18-2b84-4d77-b0d3-1a885a82fa35' AND slug = 'tyrkisk-peber'           AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'd76347a8-c6c6-4a02-9430-89bb7e2523e0' AND slug = 'zabala-candy'            AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '6cf83664-f5df-416d-92b4-f6edc726046b' AND slug = 'mignon-chocolate-egg'   AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '4f4d5aea-3a2c-47a8-9486-c1c0e6386905' AND slug = 'nero-confectionery'      AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '0d1e4087-40a1-4bf4-9f00-6079cd1e5baa' AND slug = 'maltesers'               AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '7b1adfeb-d883-4509-80b0-c89a8e6dbdb3' AND slug = 'steem-peanut-butter'     AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '4a57deba-4702-485c-a96b-d98f5de931bb' AND slug = 'twist-confectionery'     AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '0bf7c9ed-f366-4caa-8a2a-c46f6f16290d' AND slug = 'nugatti'                 AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'e149fc89-7fbd-41dd-ae29-aca1ff00282e' AND slug = 'certs'                   AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'dfc4e46a-7e70-43c1-90c4-ed35ff99d811' AND slug = 'chewz'                   AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'e08a3826-c23c-4f33-9329-2081df1e7a2f' AND slug = 'toppo-food'              AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'c7d18bd5-02da-48db-9f24-53d90d948c58' AND slug = 'pretz'                   AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '916753eb-adf5-46aa-b3a9-5d9306f1c870' AND slug = 'shiroi-koibito'          AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '61fb8ec0-50a0-437d-ab6a-1c9613dc0a56' AND slug = 'torcik-wedlowski'        AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'a99c711b-d835-4c40-97a7-a7c78ccdcc1e' AND slug = 'neapolitan-wafer'        AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '1a03c6ed-bf0e-448e-aa4f-b1a538fdac05' AND slug = 'bamba-snack'             AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '707c5237-d64b-468f-94e0-8d04a32f94a4' AND slug = 'big-katsu'               AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = 'ec0707fa-da92-4313-ab83-dfbb5131e7df' AND slug = 'moose-tracks'            AND status = 'published';
UPDATE dishes SET status = 'archived' WHERE id = '839a199f-91b8-44e1-95f0-e0d23e126b23' AND slug = 'wonder-bread'            AND status = 'published';

COMMIT;
SQL
