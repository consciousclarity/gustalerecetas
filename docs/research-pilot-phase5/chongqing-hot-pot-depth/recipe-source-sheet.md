# Source sheet — the recipe `chongqing-hot-pot-broth-base`

**Recipe slug:** `chongqing-hot-pot-broth-base` · **Dish:** `chongqing-hot-pot`
**Written:** 2026-11-30 · **Base source:** `s21-zhongguotiaowei-ningjing`

The Atlas page carries no quantities. The measured formulation lives here, in the
Recipes lane, and this sheet is the record of where every number came from. The
dish's own source sheet is `source-sheet.md`; this one covers the recipe only.

---

## 1. The base source

**`s21-zhongguotiaowei-ningjing`** — 宁静、许耀鹏、马丽娅、杜阿如娜、杨瑞香、吴楠,
《牛油麻辣味火锅底料的制作》, 《中国调味品》2019, 44(6), 150–153.
<http://www.knowcat.cn/p/20250814/2618859.html>

*Why this one:* it is the only source in the whole pilot that carries a complete
formulation with weights, a fry temperature and a fry time. Every number in the
recipe is taken from it, and nothing is averaged with anything else.

**What it is, exactly:** an industrial-production study of a 火锅底料 plant. It
works in a 5 L self-dumping electric wok with an RZ 8-200A bagging machine and an
SSD-1000 tunnel freezer. The figures are a plant's figures. This is recorded as a
gap, not smoothed over.

### The formulation (§3 结论, the concluding formula)

牛油200 g、食用盐70 g、蒜6 g、味精6 g、白糖2 g、牛肉粉9 g、辣椒14 g、花椒9 g、
郫县豆瓣酱45 g、复合香辛料3.6 g

### How those four amounts were arrived at

§2.1 — a four-factor, three-level orthogonal experiment over 辣椒, 花椒, 郫县豆瓣酱
and 复合香辛料, with 牛肉粉 tested separately by single factor (§2.2). The winning
cell is A3B3C3D3. So the four amounts are a **chosen optimum from three tested
levels each**, not a household measure. Recorded as a gap.

§2.2 — 牛肉粉 rises from a sensory score of 80 at 5 g to 94 at 11 g, falls back to
89 at 13 g, and sits at 92 and 94 at 9 g and 11 g. The source takes 9 g on cost
grounds (综合考虑产品的成本). The record follows the source and notes the
reason; it does not substitute 11 g for a better score.

### The fry

§1.3.3 — the chilli is fried at (90±2), (100±2), (110±2), (120±2) or (130±2) °C.
§2.3 — from 90 °C to 130 °C the sensory quality rises and then falls, and is
**highest at 110 °C**. The source takes 110 °C and **2 h**.

§2.3 — the mechanism, which the record keeps because it is the actual sign:
the chilli must fry until the capsaicin and the red colour have dissolved into
the fat, and the oil is then dark red (油呈暗红色时). Too hot and the colour has
not come out when the chilli scorches and turns bitter; too cool and no fragrance
develops and the fry runs long. These are the two failures the record carries.

### The preparation of the two ground things

§1.3.3 — 糍粑辣椒: the dried chilli is covered with boiling water, boiled 3–5 min,
lifted out and minced through a 1.5 cm plate. 花椒 is ground to a 6 mm particle.
复合香辛料 to a 10 mm particle. The record keeps all three, because the 1.5 cm
plate and the two particle sizes are the only things that make the texture of the
paste.

### The oil temperature the garlic goes in at

§1.3.2 — the process line reads: 原辅料预处理 → 加热至油温120 ℃左右 → 加入蒜 →
加入糍粑辣椒（设置炒制温度、时间）→ 加入郫县豆瓣至水汽干、色红油亮时 →
加入香辛料 → 用小火炒 → 待香气四溢时 → 加入食用盐、味精、白砂糖、牛肉粉 →
灌装 → 冷却成型 → 检验 → 成品.

The record follows this order exactly, with the 110 °C fry as the source states it
for the chilli.

### What the source does NOT say

- No temperature or time for the stock, the salt or the MSG stage.
- Nothing about the dipping sauce.
- Nothing about a home-scale method; the sensory panel scored a 150 g sample
  boiled in 1.4 kg of water (§1.3.5).
- Nothing about the other broths. Those are in the second source.

---

## 2. The confirming source

**`s03-ccas-renminwang`** — 《重庆火锅的起源特色》, 中国烹饪协会.
<https://m.ccas.com.cn/site/content/102759.html>

*Why this one:* it carries the order of operations from the other direction, and
it is the culinary account rather than a production study, so the two are not
copies of each other.

**What it contributes — the order of operations (§2 调料独特):**

> 正宗的毛肚火锅以厚味重油著称，传统汤汁的配制是选用郫县辣豆瓣、永川豆豉、
> 甘孜的牛油、汉源花椒为原料。先将牛油放入旺火的锅中熬化，再把豆瓣剁碎倒入，
> 待熬成酱红油后，加速炒香花椒，然后掺牛肉原汤，加进舂茸的豆豉和拍碎的冰糖、
> 老姜，加川盐、醪糟和小辣椒熬制。

Melt the tallow over a fierce fire → add the chopped doubanjiang → fry it to a
sauce-red oil → add the pepper quickly so it does not scorch → then the beef
stock, the pounded fermented beans, the cracked rock sugar, the old ginger, the
salt, the fermented glutinous rice and the small chillies.

**The order conflict, kept as a dispute.** The two sources disagree about where
the pepper sits relative to the bean paste. The production study fries the pounded
chilli first, adds the bean paste after it and the compound spice last. The
culinary account melts the tallow, fries the bean paste to a red oil, and *then*
adds the pepper quickly. The record follows the production study's order, because
that is the base source, and it states the conflict in the evidence note of both
locales rather than picking a winner silently.

**What it does NOT contribute:** no weights. Every gram in the record comes from
`s21`.

---

## 3. The ingredient ids that do not resolve

The Atlas ingredient catalogue holds 45 rows. Three of this base's ten resolve:

| record key | `ingredient_id` | resolves? |
|---|---|---|
| `doubanjiang` | `atlas:doubanjiang` | yes |
| `garlic` | `atlas:garlic` | yes |
| `salt` | `atlas:table-salt` | yes |
| `beef-tallow` | `atlas:beef-tallow` | **no** |
| `chilli` | `atlas:dried-chilli` | **no** |
| `sichuan-pepper` | `atlas:sichuan-pepper` | **no** |
| `beef-powder` | `atlas:beef-powder` | **no** |
| `msg` | `atlas:msg` | **no** |
| `sugar` | `atlas:sugar` | **no** |
| `compound-spice` | `atlas:compound-spice` | **no** |

Seven of the ten are placeholders. They are recorded that way in the record's
`agent.gaps`, and they are not to be inserted into `recipe_ingredients` until the
Atlas carries the rows. **This is one of the gaps that blocks a HIGH confidence**
for the recipe, and it is a catalogue task, not a recipe task.

---

## 4. The terms this base uses, and what they are

Not translations — the distinctions a cook needs.

- **糍粑辣椒** — the dried chilli, blanched and minced to a 1.5 cm grain. Not a
  paste; it is a coarse, damp mince that fries in the fat.
- **牛油** — beef tallow, the fat the whole base is built on. Not beef stock
  fat, not lard, not a vegetable oil.
- **郫县豆瓣酱** — the chilli bean paste, chopped before it goes in.
- **复合香辛料** — a prepared blend of ground spices, ground to a 10 mm particle.
  It is a bought or house-made blend, not one named spice.
- **牛肉粉** — beef powder, the savoury that stands in for the stock the
  production study leaves out of the formulation.
- **色红油亮 / 油呈暗红色** — the two signs of the fry, and the two the record
  keeps as cues. The first is the bean paste done; the second is the chilli fried
  far enough.
