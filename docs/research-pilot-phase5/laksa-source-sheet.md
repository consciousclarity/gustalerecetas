# Laksa — source sheet

Research date: 2026-12-03. All captures under `/home/alex/projects/gustale.com/.work/research/laksa/`.
Citation ledger with machine-verified verbatim quotes: `ledger.json` (grounded-citations; every quote was checked against its capture by `sources.py quote`).

**Tier key** — S1 primary/official register or peer-reviewed paper · S2 academic book or national newspaper with bylined author · S3 reputable news outlet with bylined journalist · S4 specialist/industry publication or trade body · S5 general web page or book from a known publisher · S6 reference work (corroborate only).

**`in_wikipedia_refs` check method** — the English, Malay and Indonesian Wikipedia articles on Laksa were fetched *only* to audit reference lists (captures `s26`/`s27`/`s28`). No Wikipedia content carries a claim. Each verdict below names the specific cite matched, or the specific cite that would have matched and did not.

**Note on the Indonesian PDF capture** — the government encyclopedia is a 344-page PDF. The capture `s07-ensiklopedia-makanan-tradisional-sumatera.txt` is the `pypdf` text extraction of the whole document; the LAKSA entry begins at line 10340. Its layout introduces soft hyphens (`\xad`) inside words (e.g. `masya­rakat`), so quotes from it are given as hyphen-free spans that survive in the capture file.

## Sources

| id | tier | lane | language | title (original script) | url | access | in_wikipedia_refs | rights | notes |
|---|---|---|---|---|---|---|---|---|---|
| s01-jkkn-laksa-penang | S1 | Malaysia (national cultural register) | English | JKKN Pemetaan Budaya — LAKSA PENANG | https://pemetaanbudaya.jkkn.gov.my/en/senibudaya/detail/910 | full text | false | Malaysia Ministry of Culture, Arts & Tourism (Jabatan Kebudayaan dan Kesenian Negara) | Not cited: English Wikipedia cites the JKKN entries for Kedah, Perlis, Kuala Kangsar and Sarang Burung laksa only, not Penang. Malay version also read (`s06`). Entry text says "15th century" traders and Chinese–Malay intermarriage. |
| s02-jkkn-laksa-johor | S1 | Malaysia (national cultural register) | Malay | JKKN Pemetaan Budaya — LAKSA JOHOR | https://pemetaanbudaya.jkkn.gov.my/senibudaya/detail/1028 | full text | false | JKKN | Not cited. Official Malay-language register entry. Says the dish is unique in using spageti, and dates Sultan Abu Bakar's Italian visit to 1885 — this conflicts with TRX's "1866". |
| s03-jkkn-laksa-sarawak | S1 | Malaysia (national cultural register) | English | JKKN Pemetaan Budaya — LAKSA SARAWAK | https://pemetaanbudaya.jkkn.gov.my/senibudaya/detail/1065 | full text | false | JKKN | Not cited as this entry; Wikipedia's Sarawak cite is "Best Sarawak Laksa in Kuching" (The Malaysian Insider, 2015). The entry's method section inconsistently calls the dish "Mi Kolok". Malay version read (`s12`). |
| s04-roots-ich-070-laksa | S1 | Singapore (national intangible heritage register) | English | Laksa (ICH-070) | https://www.roots.gov.sg/ich-landing/ich/laksa | full text | false | National Heritage Board, Singapore | Not cited. English Wikipedia cites NLB "Laksa Origins" (2004), a different article. Reference No. ICH-070; Date of Inclusion March 2019. |
| s05-roots-ich-048-peranakan | S1 | Singapore (national intangible heritage register) | English | Peranakan Cuisine in Singapore (ICH-048) | https://www.roots.gov.sg/ich-landing/ich/peranakan-cuisine-in-singapore | full text | false | National Heritage Board, Singapore | Not cited under this title. Gives the northern/southern broth split for Malaysia. Date of Inclusion April 2019 (updated March 2019). |
| s06-roots-street-hawkers | S1 | Singapore (national museum history) | English | Street Hawkers of Singapore's Past | https://www.roots.gov.sg/stories-landing/stories/street-hawkers-of-singapores-past/story | full text | false | National Heritage Board / National Museum of Singapore; by Vidya Murthy; BeMuse Vol. 3 Issue 3, Jul–Sep 2010 | Not cited. Contains the dated 1931 Ng Chen laksa-hawker record and names the official 1931 hawker committee report (not itself retrieved). |
| s07-roots-fire-ice-social-change | S1 | Singapore (national museum history) | English | Fire, Ice and Social Change | https://www.roots.gov.sg/stories-landing/stories/fire-ice-and-social-change/story | full text | false | National Heritage Board, Singapore | Not cited. |
| s08-ensiklopedia-makanan-sumatera | S1 | Indonesia (national ministry heritage inventory) | Indonesian | Ensiklopedia Makanan Tradisional Indonesia - Sumatera | https://repositori.kemendikdasmen.go.id/8306/1/ENSIKLOPEDI%20MAKANAN%20TRADISIONAL%20INDONESIA%20-%20SUMATERA.pdf | page image | false | Kementerian Pendidikan, Kebudayaan, Riset, dan Teknologi (repositori.kemendikdasmen.go.id) | Not cited; Indonesian Wikipedia references "Indonesia Magazine" (1995) instead. PDF is 344 pp; capture is full `pypdf` text extraction. LAKSA entry at line 10340 is the Riau/Pulau Penyengat entry. |
| s09-prpm-dbp-kamus-laksa | S1 | Malaysia (national language dictionary) | Malay | Carian Umum: laksa — Kamus Dewan / Kamus Pelajar | https://prpm.dbp.gov.my/cari1?keyword=laksa | full text | true | Dewan Bahasa dan Pustaka (DBP), PRPM | Cited in English Wikipedia as "Carian Umum - Laksa", Pusat Rujukan Persuratan Melayu - PRPM (retrieved 12 October 2025). Lexicographic definitions: the numeral, the noodle, and the prepared soup with named variants asam / Kedah / Johor / lemak. |
| s10-irhs-laksa-peranakan | S1 | Peer-reviewed paper (Southeast Asia) | English | Acculturation of Peranakan Culture in the Diversity of Laksa Menu in Southeast Asia | https://scholarhub.ui.ac.id/irhs/vol7/iss2/18 | full text | true | Akbar Haryo Nugroho, International Review of Humanities Studies 7(2), 2022, 550–561, DOI 10.7454/irhs.v7i2.475 (CC) | Cited in English Wikipedia (Nugroho, International Review of Humanities Studies) and in Malay Wikipedia (with DOI 10.7454/irhs.v7i2.475). Direct PDF returned 403; the complete article text was captured from the reader's rendered HTML. |
| s11-iseas-nhb-culinary-biographies | S1 | Singapore (national research report) | English | Culinary Biographies: Charting Singapore's History Through Cooking and Consumption (NHB HRG-024) | https://www.iseas.edu.sg/wp-content/uploads/2021/02/NHB-HRG-024-Culinary-Biographies-Final-Report-20201018a.pdf | full text | false | ISEAS – Yusof Ishak Institute for National University of Singapore / National Heritage Board | Not cited. 62 pp; capture is full `pypdf` extraction. The strongest chronological spine: dated newspaper citations from 1912 to 2017, and its own caveat that early entry dates are "speculative at best". |
| s12-kompas-mi-nusantara | S3 | Indonesia (national newspaper) | Indonesian | Sluuurps.. Nikmatnya Mi Nusantara | https://interaktif.kompas.id/baca/sluuurps-nikmatnya-mi-nusantara | full text | true | Kompas (Melati Mewangi, 1 December 2021) | Cited in English Wikipedia ("Sluuurps.. Nikmatnya Mi Nusantara", Kompas.id) and in Malay Wikipedia. Reports the 1391 Biluluk charter claim and attributes it to Denys Lombard; the inscription itself was NOT inspected. |
| s13-kumparan-laksa-penamaan | S3 | Indonesia (news portal) | Indonesian | Laksa dan Teori Penamaannya | https://kumparan.com/ffinariyah/laksa-dan-teori-penamaannya-2326GIsAtc7 | full text | false | Kumparan (Ffini Ariyah) | Not cited; the Indonesian/English lists cite a different Kompas article, "Sejarah Laksa, Berawal dari Pernikahan Peranakan di Asia Tenggara" (Kompas Cyber, 23 May 2020). Collects competing name etymologies. |
| s14-thestar-johor-gazette | S3 | Malaysia (national newspaper) | English | Johor To Gazette Laksa And Asam Pedas As Heritage Dishes | https://www.thestar.com.my/news/nation/2016/09/30/johor-to-gazette-laksa-and-asam-pedas-as-heritage-dishes | full text | false | The Star (Zazali Musa, 30 September 2016) | Not cited; Wikipedia cites The Star pieces by Teh Eng Hock from 2009 only. Reports the state gazettment intention and the Sultan Abu Bakar / Italy spaghetti claim, attributed to Datuk Zulkurnain Kamisan. |
| s15-kosmo-laksa-johor | S3 | Malaysia (national newspaper) | Malay | Keenakan 'terangkat' laksa Johor idea dari istana | https://www.kosmo.com.my/2021/07/04/keenakan-terangkat-laksa-johor-idea-dari-istana/ | full text | false | Kosmo (Mohd Sharkawi Londing, 4 Julai 2021) | Not cited; English Wikipedia cites a different Kosmo article, "Laksa goreng resipi dari Beijing" (26 November 2020). Bylined; quotes Yayasan Warisan Johor. States the Johor origin is unresolved among several theories. |
| s16-rri-laksa-bogor-wbtb | S3 | Indonesia (national broadcaster) | Indonesian | Laksa Bogor Resmi Menjadi Warisan Budaya Nasional | https://rri.co.id/bogor/kuliner/2913020/laksa-bogor-resmi-menjadi-warisan-budaya-nasional | full text | false | Radio Republik Indonesia (RRI) | Not cited. No byline was visible in the captured body, so tier is held conservatively at S3. Underlying WBTb legal record not read. |
| s17-thai-khanom-jeen-nam-ya-phak-dai | S5 | Thailand (specialist food reference) | English + Thai | Khanom Jeen Nam Ya Phak Dai — Spicy Fish Curry with Rice Noodles from Southern Thailand ขนมจีนน้ำยาปักษ์ใต้ | https://en.ahaan-thai.de/encyclopedia/k/khanom-jeen-nam-ya-phak-dai/ | full text | false | ahaan-thai.de, "Der Reiskoch" Thai Food Encyclopedia | Not cited. Southern Thai analogue. It is a food-blog encyclopedia (S5), so it may support the analogy's ingredients but cannot carry a lineage claim. |
| s18-thai-khanom-jeen-nam-ya | S5 | Thailand (specialist food reference) | English + Thai | Khanom Jeen Nam Ya | https://en.ahaan-thai.de/encyclopedia/k/khanom-jeen-nam-ya/ | full text | false | ahaan-thai.de | Not cited. Second southern Thai analogue, for the non-Krueang-Gaeng form. |
| s19-trx-laksa-malaysia | S4 | Malaysia (specialist/city-brand publication) | English | Laksa: Malaysia's Diverse, Distinctive and Delicious Dish | https://city.trx.my/laksa-malaysias-diverse-distinctive-and-delicious-dish | full text | false | TRX City Sdn Bhd (8 September 2021) | Not cited. The widest single variant-by-variant breakdown read (Penang, Kedah, Perlis, Terengganu, Kelantan, Melaka/Singapore, Johor, Sarawak), and one of the few sources that says outright that there is no consensus on the name's origin. |
| s20-fmt-culinary-curiosities | S3 | Malaysia (news outlet) | English | Culinary Curiosities: Where Did Laksa Come From? | https://www.freemalaysiatoday.com/category/highlight/2020/11/06/culinary-curiosities-where-did-laksa-come-from | full text | false | Free Malaysia Today (6 November 2020) | Not cited. Reports the National Geographic etymology claim; carries it as an attributed claim only. |
| s21-culturepaedia-dialect-groups | S2 | Singapore (national Chinese cultural archive) | English | Singaporean food that spans dialect groups | https://culturepaedia.singaporeccc.org.sg/popular-culture/singaporean-food-that-spans-dialect-groups | full text | false | Singapore Chinese Cultural Centre, Culturepaedia; The Nutgraf Editorial Team (2026) | Not cited. The clearest named transmission chain for the dish: Ng Juat Swee ("Janggut") → Ng Chwee Seng → Marine Parade Laksa, 49 East Coast Road, 1963. |
| s22-nlb-infopedia-laksa | S2 | Singapore (national library reference) | English | Laksa | https://www.nlb.gov.sg/main/article-detail?cmsuuid=6d5b6967-a680-4449-b3cc-91d03ab44dfd | full text | false | National Library Board, Singapore Infopedia; Joanna Tan; valid as of June 2022 | Not cited: English Wikipedia cites NLB "Laksa Origins" (eresources.nlb.gov.sg/infopedia/articles/SIP_884_2004-12-27.html, 2004), a *different* NLB article. Direct curl returns HTTP 202 with a zero-byte body; the article body was captured through the extraction tool. Contains the Siglap laksa and laksa cap variant detail. |

### s01-jkkn-laksa-penang
- **What it is:** Malaysia's national cultural-mapping register entry for Penang laksa (English version of the JKKN record).
- **Reads:**
  - "It is believed to have been brought to Malaya by traders around the 15th century, and the dish began to adapt to Malay society through the intermarriage of Chinese men and Malay women."
  - "however, when Chinese traders first introduced this dish, laksa noodles were eaten with plain broth. It was when Malay women became the wives of these traders that laksa was modified to suit local tastes."
  - "The name \"laksa\" itself is derived from the Sanskrit word meaning \"ten thousand.\""
  - "Uniquely, Penang Laksa uses noodles made from either wheat flour or rice flour."
  - "Boil the fish with salt and tamarind"
  - Ingredients list names mackerel ("mackerel"), tamarind and pineapple among the Penang laksa components.
- **Supports:** the Penang variant's fish-and-tamarind broth, its wheat-or-rice noodle choice, the Sanskrit etymology claim as stated by a Malaysian government register, and the intermarriage account as the register's own belief.

### s02-jkkn-laksa-johor
- **What it is:** Malaysia's national cultural-mapping register entry for Johor laksa, in Malay.
- **Reads:**
  - "Laksa Johor merupakan hidangan tradisional dari negeri Johor, Malaysia, yang unik kerana menggunakan spageti sebagai mi"
  - "Semasa lawatan baginda ke Eropah, khususnya Itali, pada tahun 1885"
  - "Ikan: Biasanya ikan parang atau tenggiri, direbus dan diambil isinya."
  - "Santan: Dari kelapa segar untuk kepekatan dan kelembutan kuah."
  - "Bahan-Bahan: Spageti: Direbus hingga al dente."
  - Preparation opens "Penyediaan Kuah: Rebus ikan hingga masak, asingkan isi dan kisar halus."
- **Supports:** Johor laksa's distinguishing use of spaghetti; the Sultan Abu Bakar / Italy attribution with an 1885 date; the fish (ikan parang or tenggiri), coconut milk and spice-paste build-up of the broth.

### s03-jkkn-laksa-sarawak
- **What it is:** Malaysia's national cultural-mapping register entry for Sarawak laksa (English version).
- **Reads:**
  - "Laksa Sarawak is very well-known and is an iconic dish for the people of Sarawak. The uniqueness of this laksa lies in the special spices used during its preparation."
  - "Besides the special spices, other basic ingredients include rice vermicelli, cooked chicken meat, fried tofu, omelette strips, bean sprouts, black fungus, shrimp, boiled eggs, and calamansi lime."
  - "The broth is made from a mixture of sambal belacan, coconut milk, tamarind juice, garlic, galangal, and lemongrass."
  - Method section opens "The first step in preparing Mi Kolok is to boil two litters of water with laksa spices and one or two stalks of lemongrass that have been lightly crushed."
- **Supports:** the Sarawak variant's ingredient list and broth composition (sambal belacan + coconut milk + tamarind + galangal + lemongrass), and its bihun-with-toppings assembly.

### s04-roots-ich-070-laksa
- **What it is:** Singapore's official intangible heritage register entry for laksa (reference ICH-070).
- **Reads:**
  - "The name of this dish stems from lakshah , a Hindi term for a type of noodle. The name is also said to be derived from Sanskrit."
  - "At its core, laksa is a spicy soup comprising the base ingredients of coconut milk, dried shrimp, fishcake, and prawns."
  - "This broth is served with thick rice noodles or, more infrequently, rice vermicelli."
  - "Chinese immigrants, who arrived in Malacca in the 15 th century"
  - Register fields: "Reference No .: ICH-070" and "Date of Inclusion : March 2019".
- **Supports:** Singapore laksa's core ingredients and its noodle choice; the register's own Hindi/Sanskrit naming claim; the 15th-century Malacca immigration framing as stated by the register.

### s05-roots-ich-048-peranakan
- **What it is:** Singapore's official intangible heritage register entry for Peranakan cuisine (reference ICH-048), which uses laksa as its worked example.
- **Reads:**
  - "An example of Peranakan cuisine is laksa , noodles served in a curry-based soup. In Singapore and Southern Malaysia, the curry is lemak (creamy) as it contains santan (coconut milk), while the curry in Penang and Northern Malaysia is prepared with fish stock, tamarind and pineapple instead, giving it a sour taste."
  - "References Reference No. : ICH- 048" and "Date of Inclusion : April 2019; Updated March 2019"
- **Supports:** the authoritative north/south Malaysian broth split (coconut milk versus fish stock + tamarind + pineapple); laksa as classified within a curry-based soup tradition.

### s06-roots-street-hawkers
- **What it is:** National Museum of Singapore article by Vidya Murthy on Singapore's street hawkers, published in BeMuse Vol. 3 Issue 3 (Jul–Sep 2010).
- **Reads:**
  - "On January 23, 1931, twenty-five year old Ng Chen committed suicide. He was a laksa hawker living in Duxton Road."
  - The article identifies Seow Poh Leng's response, "The Hapless Hawker: A Plea for Humane Treatment", as printed in the *Malaya Tribune* and reproduced in the official 1931 hawker committee report.
- **Supports:** the earliest firmly dated record of a named laksa seller found in this corpus (1931, Singapore, Duxton Road); laksa as an established hawker trade by that date.

### s07-roots-fire-ice-social-change
- **What it is:** National Heritage Board story on how foodways changed in colonial Singapore.
- **Reads:**
  - "Laksa became a staple menu item at pre-independence fundraising events in Singapore"
- **Supports:** laksa's public, fund-raising role in pre-independence Singapore.

### s08-ensiklopedia-makanan-sumatera
- **What it is:** Indonesian ministry heritage inventory of traditional Sumatran foods; the LAKSA entry documents the Riau / Pulau Penyengat form.
- **Reads:**
  - "Laksa adalah salah satu jenis makanan tradisional"
  - "tidak diketahui dengan pasti, tetapi yang jelas bahwa"
  - The entry's ingredient list uses "laksa kering", ikan tambakan or ikan selikur, coconut, onion, garlic, ginger, curry seasoning, grated coconut, clove, cinnamon and cardamom.
  - It states that the Tanjung Pinang and Penyengat versions are often not spicy and without coconut milk, and that the dish is served with sambal belacan, chillies and cucumber.
- **Supports:** an Indonesian national-register variant with its own ingredients and social/economic function; the register's own statement that the dish's start date is unknown.

### s09-prpm-dbp-kamus-laksa
- **What it is:** Malaysia's official Malay dictionary (Kamus Dewan / Kamus Pelajar) lookup for "laksa" on the DBP PRPM portal.
- **Reads:**
  - "Definisi : sepuluh ribu; empat ~ empat puluh ribu; berlaksa-laksa berpuluh-puluh ribu."
  - "Definisi : 1. adunan tepung beras yg bentuknya spt mi tetapi berwarna putih;"
  - "jenis-jenisnya: ~ asam; ~ Kedah; ~ Johor; ~ lemak."
- **Supports:** the lexical meaning of *laksa* (ten thousand) and the definition of the noodle as a rice-flour preparation; the officially recognised variant labels asam, Kedah, Johor and lemak.

### s10-irhs-laksa-peranakan
- **What it is:** Peer-reviewed journal article by Akbar Haryo Nugroho on Peranakan acculturation and laksa diversity across Southeast Asia.
- **Reads:**
  - "It cannot be said which region in Southeast Asia is where Laksa first appeared because each Laksa has its own characteristics."
  - "In Indonesia, the most common variant of Laksa is Laksa with coconut milk-based soup."
  - "Laksa Bogor is probably the most famous variant of Laksa in Indonesia, originating from Bogor, West Java."
  - "Palembang Laksan (Laksan Palembang) is a typical food from the city of Palembang in Indonesia."
  - "Laksa Betawi (Laksa Betawi) is a variant of laksa from Jakarta, Indonesia, similar to Laksa Bogor. However, Laksa Betawi is accompanied by basil leaves, spring onions, vermicelli, and"
  - "Laksa Banjar is a variant of laksa from the city of Banjarmasin in Indonesia which has haruan fish as one of its ingredients."
  - "Types of Laksa are generally classified based on the soup used in the recipe"
  - "Thick-textured rice noodles, also known as \"laksa noodles\" are most commonly used."
  - "The culinary culture of the Peranakans (also known as Nyonya culinary) originates from the descendants of early Chinese immigrants"
  - "There are several growing regional variations in the cuisine of the Nyonya. Dishes from Penang"
  - "In Singapore, Laksa is believed to have emerged after the interaction between the Peranakans and the local Malays."
- **Supports:** the noodle-soup / broth-class taxonomy that supports a `noodle-soup` lineage classification; the Indonesian variant inventory (Bogor, Betawi, Banjar, Palembang Laksan, Medan, Tangerang); the scholarly statement that no single first-appearance region can be named.

### s11-iseas-nhb-culinary-biographies
- **What it is:** 62-page official research report (NHB HRG-024) by ISEAS and the National Heritage Board, charting Singapore's food history through newspaper and archival citations.
- **Reads:**
  - "A dish called laksa—which includes vermicelli and black fungus—is first mentioned in local newspapers as a “familiar” street hawker dish beloved by Chinese coolies and Straits schoolboys alike." (1912)
  - "The name “laksa” is also widely referred to a type of rice-flour noodles, typically manufactured by Chinese people. Western observers likened it to macaroni or Italian pasta." (1920s)
  - "While delivering a lecture to the Chinese Christian Association, Lim Boon Keng uses laksa as a metaphor to describe how “mixed” the social life of Singapore was. He also describes laksa as a “famous Chinese dish”." (1926)
  - "Laksa is a dish that is often served at fund-raising bazaars, suggesting that it is popularly enjoyed by the public." (1930s)
  - "Seow Poh Leng, a prominent banker and advocate for street hawkers, eulogizes the suicide death of a laksa-seller, who faced poverty and police harassment." (1931)
  - "The Malaya Tribune describes laksa as a “Malay concoction”." (1948)
  - "Newspaper journalists in Malaya begin to make comparisons between laksa in Penang and Singapore, sparking a decades-long rivalry." (1950s)
  - 1939 fund-raising passage: "Local dishes, such as Laksa and [Popiah] are sometimes served" — cited "(STS, 5 Feb 1939)".
  - 1951 passage: "Laksa is produced by another out of vermicelli, roti babi out of bread, eggs, mackerel and tamarind and minced beef, onions and garlic. (ST, 16 Dec 1951)"
  - Caveat: "similarly difficult to place an accurate date on when these edibles first entered Singapore from abroad, given the lack of regular documentation of edibles in their prepared form, often in the privacy of a home. Any such claims are speculative at best"
- **Supports:** the dated chronology of laksa in the written record (1912 → 1931 → 1939 → 1948 → 1950s → 1976/1979 → 1980s → 1986); laksa's shifting national description (Chinese dish 1926 → "Malay concoction" 1948); a dated ingredient list (vermicelli, black fungus, mackerel, tamarind, minced beef); and the report's own explicit limit on early dating.

### s12-kompas-mi-nusantara
- **What it is:** Kompas "Tutur Visual" feature by Melati Mewangi (1 December 2021) on Indonesian noodles, including the 1391 Biluluk charter claim.
- **Reads:**
  - "Berawal dari kata hanglaksa yang ditemukan di Piagam Biluluk pada 1391. Hanglaksa artinya pembuat bihun."
  - "di Pulau Jawa diduga sudah ada sejak zaman Majapahit."
  - "Dalam bahasa Sanskerta, laksa bermakna seratus ribu, merujuk pada banyaknya jumlah untaian bihun."
- **Supports:** the existence and exact wording of the 1391 Biluluk claim *as an Indonesian newspaper report of an inscription*. The article attributes it to Prof. Denys Lombard. It does not establish that the inscription describes the modern dish — indeed the article itself glosses *hanglaksa* as "pembuat bihun" (maker of vermicelli).

### s13-kumparan-laksa-penamaan
- **What it is:** Kumparan feature by Ffini Ariyah collecting competing etymologies for the name "laksa".
- **Reads:**
  - "a kata “ lakshah ” yang memiliki arti bihun. Namun nama laksa juga dimungkinkan berasal dari bahasa Sanskerta"
  - "kian, penamaan laksa sendiri masih simpang siur asalnya" (the naming of laksa itself remains scattered/conflicting in origin)
- **Supports:** that multiple mutually exclusive etymologies circulate in Indonesian-language writing, and the Sanskrit/Hindi *lakshah* line of argument.

### s14-thestar-johor-gazette
- **What it is:** The Star report (Zazali Musa, 30 September 2016) on the state government's plan to gazette Johor laksa and asam pedas.
- **Reads:**
  - "State Youth, Sports, Culture and Heritage committee chairman Datuk Zulkurnain Kamisan said the state government had agreed to gazette the two dishes."
  - "the dish used only spaghetti instead of laksa noodles. He believed that it began being used after the late Sultan Abu Bakar visited Italy and introduced it to the Johor royal household."
  - "Try replacing spaghetti with yellow noodles or other types of noodles for laksa Johor , it does not taste the same as the original laksa Johor ,"
- **Supports:** the Johor gazettment proposal and the date (2016); the spaghetti attribution, stated as Zulkurnain Kamisan's belief rather than as established history.

### s15-kosmo-laksa-johor
- **What it is:** Kosmo Malay-language feature by Mohd Sharkawi Londing (4 July 2021) on Johor laksa and the palace spaghetti story.
- **Reads:**
  - "Tuanku Sultan Abu Bakar berangkat ke Itali dan menemukan makanan yang menggunakan spageti iaitu spageti bolognese."
  - "LAKSA Johor menggunakan spageti bagi laksanya sementara ikan parang, kembung serta isi udang pula digunakan sebagai bahan utama membuat kuah."
  - "Menjelaskan mengenai sejarah laksa Johor itu, Pengarah Yayasan Warisan Johor, Sharil Nizam Abdul Rahim berkata" — followed by the statement that the true origin is unresolved because several theories exist.
- **Supports:** the Johor spaghetti origin story as an attributed palace claim; the Johor ingredient distinction (spaghetti + ikan parang/kembung + shrimp); the explicit statement that Johor laksa's origin is contested.

### s16-rri-laksa-bogor-wbtb
- **What it is:** Radio Republik Indonesia report on Laksa Bogor's designation as a national intangible cultural heritage (WBTb).
- **Reads:**
  - "Laksa Bogor Resmi Menjadi Warisan Budaya Nasional"
  - "Kementerian Kebudayaan Republik Indonesia mengumumkan hasil penetapan WBTb Indonesia termin ketiga"
  - The report gives the provincial recognition date as "3 Februari 2026" and the national announcement as "Jumat, 6 November 2026".
  - "Keberadaan Laksa Bogor juga menjadi bagian dari kekayaan kuliner" — with Laksa Gang Aut named, operating since 1990, using oncom merah, tofu, bihun, broth, daun kemangi and santan kelapa.
- **Supports:** Laksa Bogor's current heritage status and date; the existence of a named Bogor variant and its ingredients. Does not establish the dish's age or birthplace.

### s17-thai-khanom-jeen-nam-ya-phak-dai
- **What it is:** Thai food encyclopedia entry for the southern Thai rice-noodle dish ขนมจีนน้ำยาปักษ์ใต้.
- **Reads:**
  - "Khanom Jeen Nam Ya Phak Dai Spicy Fish Curry with Rice Noodles from Southern Thailand ขนมจีนน้ำยาปักษ์ใต้"
  - "is a southern Thai dish of rice noodles served with a spicy fish curry sauce. The sauce is"
  - "based on the southern Thai curry paste Krueang Gaeng Pak Dai with turmeric, lemongrass, galangal, and chilis, and contains pounded fish."
  - "The dish is typically served with a selection of raw vegetables such as green beans, cucumber, and bean sprouts."
  - Name breakdown: "Khanom Jeen ( ขนมจีน ) Fresh or fermented rice vermicelli Nam Ya ( น้ำยา ) Nam Ya Curry Phak Dai ( ปักษ์ใต้ ) Southern Thailand (cultural)"
- **Supports:** the existence, name, ingredients and format of the southern Thai analogue. It supplies *no* statement that this dish descends from or is the same as laksa.

### s18-thai-khanom-jeen-nam-ya
- **What it is:** Thai food encyclopedia entry for the non-Krueang-Gaeng southern Thai noodle curry ขนมจีนน้ำยา.
- **Reads:**
  - "Khanom Jeen Nam Ya" — the dish described as a southern Thai rice-noodle dish whose broth does not use coconut milk and whose flavour comes from galangal and pounded fish.
- **Supports:** a second southern Thai form, useful to show that the Thai noodle-curry family has its own internal variation.

### s19-trx-laksa-malaysia
- **What it is:** TRX City (Tun Razak Exchange city-brand publication) survey of Malaysian laksa styles, 8 September 2021.
- **Reads:**
  - "The origin of the name ‘laksa’ is unclear. One theory traces it back to the Hindi or Persian word lakhshah , which refers to the type of noodles used in the soup. It may have also been derived from the Cantonese word lɐ̀t sá which literally means ‘spicy sand’, due to the sandy and gritty texture of the broth."
  - "To date, there is no consensus on its origins or whether the word ‘laksa’ refers to the noodle or its soup or sauce."
  - "the Penang asam laksa and laksa varieties from Perlis and Kedah all have a fish broth base. They all also use rice noodles."
  - "The traditional Penang laksa uses lemongrass, galangal and fresh chilies in its broth. It also employs a lot of tamarind juice and shrimp paste (petis udang), giving it a distinctive sweet, sour and spicy taste. It is also served with cucumbers, pineapples, sliced torch ginger ( bunga kantan) and mint leaves."
  - "The Perlis laksa is more interesting; featuring a fish and eel-based broth, and eaten with charred glutinous rice with spicy coconut and shrimp filling (pulut udang ) in addition to the conventional rice noodles."
  - "In Terengganu, the laksa kuah mentah (literally, laksa in uncooked sauce) is considered a Hari Raya delicacy."
  - "Kelantan’s laksam (a portmanteau of laksa and asam , indicating its tangy taste)"
  - "In East Malaysia, the soupier Sarawak laksa features a unique confluence of Malay, Chinese and native Sarawakian flavours."
  - "Instead of the thicker rice noodles, the Sarawak laksa is eaten with thin vermicelli noodles, or bihun, together with shredded omelette, shredded chicken, blanched prawns, and lime."
  - "Meanwhile, laksa Johor is a unique fusion of East meets West, nowadays using spaghetti as opposed to the traditional Asian noodles." — the same passage dates Sultan Abu Bakar's first European visit to "1866".
- **Supports:** variant-by-variant broth, noodle and topping distinctions across eight Malaysian forms; the "no consensus" statement on the name's origin; bunga kantan and petis udang as Penang ingredients.

### s20-fmt-culinary-curiosities
- **What it is:** Free Malaysia Today feature (6 November 2020) on laksa's etymology.
- **Reads:**
  - "According to National Geographic, the name, “laksa”, originates from an ancient Persian word that means “noodles”."
  - "There are numerous theories on the origin of the name ‘laksa’."
- **Supports:** the Persian etymology *as an attributed National Geographic claim*, and the fact that competing theories circulate.

### s21-culturepaedia-dialect-groups
- **What it is:** Culturepaedia (Singapore Chinese Cultural Centre) editorial feature by The Nutgraf Editorial Team on Singaporean foods that transcend dialect-group boundaries.
- **Reads:**
  - "Few dishes are as beloved in Singapore as laksa, a noodle soup whose very name might derive from the Sanskrit laksha (“hundred thousand”), referring to its multitude of ingredients."
  - "In Singapore, laksa is the default shorthand for the variant known as curry laksa, whose broth is enriched with coconut milk and, occasionally, dried earthworms."
  - "the earliest laksa variants may have been introduced as early as the 15th century, when a wave of mainland Chinese traders settled down in the Malay Peninsula."
  - "A popular subset of curry laksa in Singapore is the Peranakan-inspired Katong laksa, named after the residential neighbourhood where its Hokkien progenitor Ng Juat Swee (nicknamed “Janggut”, Malay for “beard”), lived and plied his trade in the 1940s."
  - "As an unlicensed hawker, Janggut supposedly started this practice “so that customers could eat quickly in the event that the enforcement officer came along”."
  - "Janggut later taught his brother Ng Chwee Seng how to make laksa. The duo set up Marine Parade Laksa at 49 East Coast Road in 1963; Chwee Seng and his family continued the business after Janggut died in 1986."
  - "Katong laksa does not involve yellow noodles, and its rice noodles are cut into bite-size pieces that can be eaten with just a spoon."
- **Supports:** a named, dated transmission chain within Singapore (Janggut → Ng Chwee Seng → Marine Parade Laksa, 1963, 49 East Coast Road); Katong laksa's noodle format as a deliberate hawking adaptation; the curry-laksa/coconut-milk default for Singapore.

### s22-nlb-infopedia-laksa
- **What it is:** National Library Board Infopedia article "Laksa" by Joanna Tan, valid as of June 2022, with a full bibliography.
- **Reads:**
  - "Laksa is a dish of rice noodles in curry or hot soup. In Singapore, the gravy of this rice noodle dish typically contains coconut milk, and the dish is often referred as Singapore laksa. Because of the coconut milk, it is also sometimes called laksa lemak or curry laksa."
  - "There are differing opinions about the origin of the name "laksa". Some believed it comes from the Hindi word *lakshah*, which means "hundred thousand", because of the many ingredients that goes into the dish."
  - "The origin of this noodle dish as is known in Singapore is uncertain. It might possibly be a creation by the [Peranakans](...) or Straits Chinese, who have mixed Chinese and Malay/Indonesian heritage, given the inclusion of rice noodles, which is used by the Chinese, and spice paste by the Malays."
  - "The base of the laksa gravy is the spice paste, which is made from the essential ingredient laksa leaves (*Persicaria odorata (Lour.) Sojak or Polygonum odoratum Lour.*), lemongrass, galangal, candlenuts, turmeric, shallots, [chillies](...), garlic and [belacan](...) (dried prawn paste and dried shrimps)."
  - "one that reportedly started along Sungei Road in 1956 was founded by Wong Yew Hwa, whose stall eventually relocated to the junction of Jalan Berseh and Townsend Road. Unlike other hawkers in the area, Wong uses fresh coconut milk without any condensed milk to create a lighter gravy."
  - "Siglap laksa or *laksa Siglap* in Malay, from the coastal kampong village of Siglap, is not widely available in Singapore."
  - "Besides coconut cream, a key ingredient in making the broth is fish meat, specifically the *ikan parang* (wolf herring) and *ikan kembong* (mackerel) as well as the bones of ikan kurau (threadfin)."
  - "Siglap laksa is accompanied by cucumber and beansprouts, rather than the prawns, cockles or fishcakes common in Singapore laksa."
  - "Regional variations of laksa include the Penang assam laksa, which has a tangy taste because of its use of tamarind (assam)."
  - "Some states in Malaysia have their own version of laksa, such as Kuala Perlis laksa, Johor laksa, Pahang laksa, Sarawak laksa, etc."
  - Its bibliography cites "Jean Duruz," and the article title "*Laksa Nation: Tastes of " in *Culinary Nationalism in Asia* (Bloomsbury Academic, 2019), 248 — a lead to a scholarly treatment of the same dish.
- **Supports:** Singapore laksa's spice-paste composition with botanical identifications; the Siglap laksa variant and *laksa cap* noodle format; the Sungei Road 1956 stall with its no-condensed-milk method; the regional-variant list; and the Peranakan-creation hypothesis stated as one possibility among several.

## Facts

| # | fact (English, your own words, max 25 words) | type (identity/place/date/technique/sensory/environment/trade/naming/record) | specific (yes/no) | locator (exact passage, quoted in the source's script) | source id | notes (what the source does NOT establish) |
|---|---|---|---|---|---|---|
| 1 | Laksa is a noodle soup; in Singapore the gravy typically contains coconut milk, so it is also called laksa lemak or curry laksa. | identity | yes | "Laksa is a dish of rice noodles in curry or hot soup. In Singapore, the gravy of this rice noodle dish typically contains coconut milk" | s22-nlb-infopedia-laksa | Does not establish that this is the dish's origin point; the same article calls the origin uncertain. |
| 2 | Singapore laksa's core broth ingredients are coconut milk, dried shrimp, fishcake and prawns, served with thick rice noodles. | identity | yes | "At its core, laksa is a spicy soup comprising the base ingredients of coconut milk, dried shrimp, fishcake, and prawns." | s04-roots-ich-070-laksa | Does not specify regional variants beyond Singapore, nor the noodle's width in other forms. |
| 3 | In Singapore and southern Malaysia the curry is lemak (coconut milk); in Penang and northern Malaysia it is fish stock with tamarind and pineapple. | place | yes | "In Singapore and Southern Malaysia, the curry is lemak (creamy) as it contains santan (coconut milk), while the curry in Penang and Northern Malaysia is prepared with fish stock, tamarind and pineapple instead, giving it a sour taste." | s05-roots-ich-048-peranakan | Does not enumerate every state or name the responsible cooks. |
| 4 | Penang laksa uses noodles made from either wheat flour or rice flour. | technique | yes | "Uniquely, Penang Laksa uses noodles made from either wheat flour or rice flour." | s01-jkkn-laksa-penang | Does not say which is traditional or when the change happened. |
| 5 | Penang laksa's broth is built by boiling fish with salt and tamarind. | technique | yes | "Boil the fish with salt and tamarind" | s01-jkkn-laksa-penang | Does not give fish quantities or the tamarind form (fresh/sliced/paste). |
| 6 | Penang laksa's broth uses lemongrass, galangal, fresh chillies, tamarind juice and shrimp paste, served with cucumber, pineapple, bunga kantan and mint. | sensory | yes | "The traditional Penang laksa uses lemongrass, galangal and fresh chilies in its broth. It also employs a lot of tamarind juice and shrimp paste (petis udang), giving it a distinctive sweet, sour and spicy taste. It is also served with cucumbers, pineapples, sliced torch ginger ( bunga kantan) and mint leaves." | s19-trx-laksa-malaysia | A magazine-style city-brand article; it does not cite its own sources. |
| 7 | Johor laksa is distinguished by using spageti (spaghetti) as its noodle. | identity | yes | "Laksa Johor merupakan hidangan tradisional dari negeri Johor, Malaysia, yang unik kerana menggunakan spageti sebagai mi" | s02-jkkn-laksa-johor | Does not establish the date the spaghetti entered the dish. |
| 8 | JKKN dates Sultan Abu Bakar's Italian visit, after which palace cooks adapted spageti, to 1885. | date | yes | "Semasa lawatan baginda ke Eropah, khususnya Itali, pada tahun 1885" | s02-jkkn-laksa-johor | TRX instead says 1866; JKKN gives no primary citation for 1885. |
| 9 | Johor laksa's broth uses ikan parang or tenggiri with coconut milk for body. | technique | yes | "Ikan: Biasanya ikan parang atau tenggiri, direbus dan diambil isinya." | s02-jkkn-laksa-johor | Does not give proportions. |
| 10 | Sarawak laksa combines rice vermicelli with chicken, fried tofu, omelette strips, bean sprouts, black fungus, shrimp, boiled eggs and calamansi. | identity | yes | "Besides the special spices, other basic ingredients include rice vermicelli, cooked chicken meat, fried tofu, omelette strips, bean sprouts, black fungus, shrimp, boiled eggs, and calamansi lime." | s03-jkkn-laksa-sarawak | Does not give a date or origin. The entry's method text calls the dish "Mi Kolok". |
| 11 | Sarawak laksa's broth mixes sambal belacan, coconut milk, tamarind juice, garlic, galangal and lemongrass. | technique | yes | "The broth is made from a mixture of sambal belacan, coconut milk, tamarind juice, garlic, galangal, and lemongrass." | s03-jkkn-laksa-sarawak | Does not state whether tamarind is juice or extract. |
| 12 | Malaysian laksa exists in distinct state forms: Penang asam, Kedah, Perlis, Terengganu kuah mentah, Kelantan laksam, Johor and Sarawak. | place | yes | "the Penang asam laksa and laksa varieties from Perlis and Kedah all have a fish broth base. They all also use rice noodles." | s19-trx-laksa-malaysia | Does not claim these exhaust the variants; NLB adds Kuala Perlis and Pahang. |
| 13 | Perlis laksa uses a fish and eel broth and is eaten with charred glutinous rice with pulut udang. | technique | yes | "The Perlis laksa is more interesting; featuring a fish and eel-based broth, and eaten with charred glutinous rice with spicy coconut and shrimp filling (pulut udang ) in addition to the conventional rice noodles." | s19-trx-laksa-malaysia | Names no eel species. |
| 14 | Terengganu's laksa kuah mentah uses uncooked sauce of scad fish, garlic, onion, black pepper and coconut milk, and is a Hari Raya dish. | identity | yes | "In Terengganu, the laksa kuah mentah (literally, laksa in uncooked sauce) is considered a Hari Raya delicacy." | s19-trx-laksa-malaysia | The sauce-composition sentence follows immediately in the same paragraph but is not separately quoted here. |
| 15 | Kelantan calls its variant laksam, a portmanteau of laksa and asam, and serves it with blanched vegetables. | naming | yes | "Kelantan’s laksam (a portmanteau of laksa and asam , indicating its tangy taste)" | s19-trx-laksa-malaysia | Does not date the portmanteau. |
| 16 | Sarawak laksa is eaten with thin vermicelli (bihun) with shredded omelette, shredded chicken, blanched prawns and lime. | technique | yes | "Instead of the thicker rice noodles, the Sarawak laksa is eaten with thin vermicelli noodles, or bihun, together with shredded omelette, shredded chicken, blanched prawns, and lime." | s19-trx-laksa-malaysia | Does not explain the shift from thick to thin noodles. |
| 17 | Malaysian sources state plainly that there is no consensus on the origin of the name laksa. | naming | yes | "To date, there is no consensus on its origins or whether the word ‘laksa’ refers to the noodle or its soup or sauce." | s19-trx-laksa-malaysia | A single publication's summary; does not adjudicate among the etymologies. |
| 18 | Competing etymologies include Hindi/Persian lakhshah, Cantonese lɐ̀t sá ("spicy sand"), and a Hokkien "dirty" reading. | naming | yes | "It may have also been derived from the Cantonese word lɐ̀t sá which literally means ‘spicy sand’, due to the sandy and gritty texture of the broth." | s19-trx-laksa-malaysia | TRX presents these as theories, not findings. |
| 19 | The Malay official dictionary defines laksa both as ten thousand and as a rice-flour noodle like mi but white. | naming | yes | "Definisi : 1. adunan tepung beras yg bentuknya spt mi tetapi berwarna putih;" | s09-prpm-dbp-kamus-laksa | The lexical record does not connect the numeral sense to the dish. |
| 20 | The Malay official dictionary lists the recognised laksa variants as asam, Kedah, Johor and lemak. | identity | yes | "jenis-jenisnya: ~ asam; ~ Kedah; ~ Johor; ~ lemak." | s09-prpm-dbp-kamus-laksa | A lexical list of labels; it does not define each variant. |
| 21 | The numeral sense of laksa in Malay is ten thousand, used up to forty thousand. | naming | yes | "Definisi : sepuluh ribu; empat ~ empat puluh ribu; berlaksa-laksa berpuluh-puluh ribu." | s09-prpm-dbp-kamus-laksa | A dictionary entry only. |
| 22 | Singapore's heritage register derives the dish's name from the Hindi lakshah, and also says Sanskrit. | naming | yes | "The name of this dish stems from lakshah , a Hindi term for a type of noodle. The name is also said to be derived from Sanskrit." | s04-roots-ich-070-laksa | The register itself marks the derivation as "also said to be"; no primary evidence offered. |
| 23 | Singapore's heritage register links laksa to Chinese immigrants arriving in Malacca in the 15th century. | date | yes | "Chinese immigrants, who arrived in Malacca in the 15 th century" | s04-roots-ich-070-laksa | Does not date the dish itself, only the migration it attributes. |
| 24 | A 1912 Singapore newspaper first mentions laksa as a familiar street-hawker dish of vermicelli and black fungus. | record | yes | "A dish called laksa—which includes vermicelli and black fungus—is first mentioned in local newspapers as a “familiar” street hawker dish beloved by Chinese coolies and Straits schoolboys alike." | s11-iseas-nhb-culinary-biographies | "First mentioned" is the report's framing of its own newspaper search, not proof of the dish's first appearance. |
| 25 | By the 1920s "laksa" also denoted a Chinese-manufactured rice-flour noodle compared to macaroni. | record | yes | "The name “laksa” is also widely referred to a type of rice-flour noodles, typically manufactured by Chinese people. Western observers likened it to macaroni or Italian pasta." | s11-iseas-nhb-culinary-biographies | The report itself notes the word's shifting referent, so a 1912 mention need not be the soup. |
| 26 | Lim Boon Keng called laksa a famous Chinese dish in a 1926 lecture, using it as a metaphor for mixed Singaporean society. | naming | yes | "While delivering a lecture to the Chinese Christian Association, Lim Boon Keng uses laksa as a metaphor to describe how “mixed” the social life of Singapore was. He also describes laksa as a “famous Chinese dish”." | s11-iseas-nhb-culinary-biographies | A quoted public characterisation, not an origin claim. |
| 27 | In 1939 Singapore's China Relief Fund served laksa at a fund-raising café for war orphans. | environment | yes | "Local dishes, such as Laksa and [Popiah] are sometimes served" | s11-iseas-nhb-culinary-biographies | The report notes the irony of serving a 'local' dish for a 'Chinese' cause; it does not date the dish. |
| 28 | The Malaya Tribune described laksa as a Malay concoction in 1948. | naming | yes | "The Malaya Tribune describes laksa as a “Malay concoction”." | s11-iseas-nhb-culinary-biographies | Shows how the dish's national label shifted; it does not settle origin. |
| 29 | By the 1950s Malayan newspapers began pitting Penang laksa against Singapore laksa in a long rivalry. | record | yes | "Newspaper journalists in Malaya begin to make comparisons between laksa in Penang and Singapore, sparking a decades-long rivalry." | s11-iseas-nhb-culinary-biographies | Does not name the papers or dates within the decade. |
| 30 | A 1951 Straits Times item lists laksa among foods Malayan students abroad made from vermicelli, mackerel and tamarind. | record | yes | "Laksa is produced by another out of vermicelli, roti babi out of bread, eggs, mackerel and tamarind and minced beef, onions and garlic. (ST, 16 Dec 1951)" | s11-iseas-nhb-culinary-biographies | A London-student context; not a recipe or an origin. |
| 31 | A laksa hawker named Ng Chen of Duxton Road died on 23 January 1931. | record | yes | "On January 23, 1931, twenty-five year old Ng Chen committed suicide. He was a laksa hawker living in Duxton Road." | s06-roots-street-hawkers | The article relies on the official 1931 hawker committee report, which was not itself retrieved. |
| 32 | The official NHB/ISEAS report warns that dating laksa's first entry into Singapore is speculative. | record | no | "similarly difficult to place an accurate date on when these edibles first entered Singapore from abroad, given the lack of regular documentation of edibles in their prepared form" | s11-iseas-nhb-culinary-biographies | This is the report's caveat on its own early-timeline rows (400s BCE–1500s). |
| 33 | In Singapore, Ng Juat Swee ("Janggut") hawked laksa in the 1940s and taught his brother Ng Chwee Seng, who opened Marine Parade Laksa at 49 East Coast Road in 1963. | trade | yes | "Janggut later taught his brother Ng Chwee Seng how to make laksa. The duo set up Marine Parade Laksa at 49 East Coast Road in 1963; Chwee Seng and his family continued the business after Janggut died in 1986." | s21-culturepaedia-dialect-groups | A Singapore-internal transmission, not a movement between places; it does not say where Janggut learned the dish. |
| 34 | Katong laksa cuts its rice noodles short so it can be eaten with a spoon, a response to hawker enforcement pressure. | technique | yes | "As an unlicensed hawker, Janggut supposedly started this practice “so that customers could eat quickly in the event that the enforcement officer came along”." | s21-culturepaedia-dialect-groups | The claim is hedged ("supposedly") by the source itself. |
| 35 | The Sungei Road laksa stall that started in 1956 was founded by Wong Yew Hwa and used fresh coconut milk without condensed milk. | record | yes | "one that reportedly started along Sungei Road in 1956 was founded by Wong Yew Hwa, whose stall eventually relocated to the junction of Jalan Berseh and Townsend Road. Unlike other hawkers in the area, Wong uses fresh coconut milk without any condensed milk to create a lighter gravy." | s22-nlb-infopedia-laksa | The NLB article cites a 2010 Business Times piece; the 1956 origin is reported, not independently verified here. |
| 36 | Siglap laksa uses laksa cap noodles shaped into coils or figure eight, with ikan parang, ikan kembong and ikan kurau bones. | identity | yes | "Siglap laksa or *laksa Siglap* in Malay, from the coastal kampong village of Siglap, is not widely available in Singapore." | s22-nlb-infopedia-laksa | The broth-detail sentence follows in the same paragraph but is separately quoted at fact 37. |
| 37 | Siglap laksa is served with cucumber and beansprouts rather than the prawns, cockles or fishcakes of mainstream Singapore laksa. | sensory | yes | "Siglap laksa is accompanied by cucumber and beansprouts, rather than the prawns, cockles or fishcakes common in Singapore laksa." | s22-nlb-infopedia-laksa | Cites a 2018 blog recipe for laksa Siglap, which is weaker than the register sources. |
| 38 | Singapore laksa's gravy spice paste contains laksa leaves (Persicaria odorata), lemongrass, galangal, candlenuts, turmeric, shallots, chillies, garlic and belacan. | technique | yes | "The base of the laksa gravy is the spice paste, which is made from the essential ingredient laksa leaves (*Persicaria odorata (Lour.) Sojak or Polygonum odoratum Lour.*), lemongrass, galangal, candlenuts, turmeric, shallots, [chillies](https://www.nlb.gov.sg/main/article-detail?cmsuuid=9fd93d87-dc99-44b4-8b2d-336ab917c0a1), garlic and [belacan](https://www.nlb.gov.sg/main/article-detail?cmsuuid=146f9837-0235-4f66-a847-2a6e2178b9df) (dried prawn paste and dried shrimps)." | s22-nlb-infopedia-laksa | Does not distinguish which component is optional in practice. |
| 39 | NLB lists Penang assam laksa, Kuala Perlis, Johor, Pahang and Sarawak laksa as regional variations. | place | yes | "Some states in Malaysia have their own version of laksa, such as Kuala Perlis laksa, Johor laksa, Pahang laksa, Sarawak laksa, etc." | s22-nlb-infopedia-laksa | A list, not a taxonomy. |
| 40 | The Malaysian cultural register states that laksa originated from the Peranakan community. | identity | yes | "Laksa is a dish that originated from the Peranakan community." | s01-jkkn-laksa-penang | The same register adds that it was "believed to have been brought to Malaya by traders around the 15th century"; it gives no primary citation. |
| 41 | The register describes the dish's modification: plain broth at first, then adapted to Malay tastes once Chinese traders married Malay women. | trade | yes | "however, when Chinese traders first introduced this dish, laksa noodles were eaten with plain broth. It was when Malay women became the wives of these traders that laksa was modified to suit local tastes." | s01-jkkn-laksa-penang | The register's own account; no primary record cited, and the phrase "this dish" presumes a prior dish. |
| 42 | The Indonesian government encyclopedia records laksa as an inherited Malay food of Pulau Penyengat in Riau, of unknown start date. | place | yes | "tidak diketahui dengan pasti, tetapi yang jelas bahwa" | s08-ensiklopedia-makanan-sumatera | The capture's soft hyphens split "masya­rakat"; the quote is hyphen-free and matches the file. |
| 43 | The Riau entry lists laksa kering with ikan tambakan or ikan selikur, coconut and whole spices for the Indonesian form. | technique | yes | "melayu yang tinggal di Pulau (Oesa) Penyengat" | s08-ensiklopedia-makanan-sumatera | The full ingredient list is in the same entry but the quoted span is the entry's opening clause. |
| 44 | A peer-reviewed study states no single region of Southeast Asia can be named as where laksa first appeared. | identity | yes | "It cannot be said which region in Southeast Asia is where Laksa first appeared because each Laksa has its own characteristics." | s10-irhs-laksa-peranakan | A scholarly position of irreconcilable plurality, not an origin finding. |
| 45 | That study classifies laksa types by the soup used in the recipe, with thick rice noodles the most common noodle. | identity | yes | "Types of Laksa are generally classified based on the soup used in the recipe" | s10-irhs-laksa-peranakan | Supports the `noodle-soup` family classification by broth type; it does not use Gustale's vocabulary. |
| 46 | The same study holds the most common Indonesian laksa uses a coconut-milk soup. | place | yes | "In Indonesia, the most common variant of Laksa is Laksa with coconut milk-based soup." | s10-irhs-laksa-peranakan | A generalisation over Indonesia; regional exceptions are given elsewhere in the same article. |
| 47 | The study lists distinct Indonesian forms including Laksa Bogor, Betawi, Banjar, Palembang Laksan, Medan and Tangerang. | place | yes | "Laksa Bogor is probably the most famous variant of Laksa in Indonesia, originating from Bogor, West Java." | s10-irhs-laksa-peranakan | Only Bogor is dated or located by this quote; the others are named in the same article. |
| 48 | The study attributes Peranakan culinary culture to descendants of early Chinese immigrants and says Singapore laksa emerged from Peranakan–Malay interaction. | trade | yes | "In Singapore, Laksa is believed to have emerged after the interaction between the Peranakans and the local Malays." | s10-irhs-laksa-peranakan | Hedged ("believed to have emerged"); it names no cook, publication or date. |
| 49 | The study reports Penang laksa carries Thai influence while Singapore and Malacca versions carry greater Indonesian and coconut influence. | trade | yes | "There are several growing regional variations in the cuisine of the Nyonya. Dishes from Penang" | s10-irhs-laksa-peranakan | A regional influence claim, not a transmission event with a source. |
| 50 | An Indonesian newspaper reports a 1391 charter word hanglaksa, glossed as maker of vermicelli. | record | yes | "Berawal dari kata hanglaksa yang ditemukan di Piagam Biluluk pada 1391. Hanglaksa artinya pembuat bihun." | s12-kompas-mi-nusantara | The 1391 inscription was NOT read. The gloss itself points to a vermicelli maker, not the soup. |
| 51 | The same Indonesian report dates the dish's presence in Java to the Majapahit period as a conjecture. | date | no | "di Pulau Jawa diduga sudah ada sejak zaman Majapahit." | s12-kompas-mi-nusantara | Uses "diduga" (alleged); a conjecture reported by the article, not an established date. |
| 52 | Johor's heritage committee chairman said in 2016 that the state would gazette Johor laksa and asam pedas. | record | yes | "State Youth, Sports, Culture and Heritage committee chairman Datuk Zulkurnain Kamisan said the state government had agreed to gazette the two dishes." | s14-thestar-johor-gazette | The gazette itself was not retrieved; this is the intention as reported. |
| 53 | The same official attributed Johor's spaghetti to Sultan Abu Bakar's visit to Italy. | trade | yes | "the dish used only spaghetti instead of laksa noodles. He believed that it began being used after the late Sultan Abu Bakar visited Italy and introduced it to the Johor royal household." | s14-thestar-johor-gazette | Explicitly "He believed"; no year given here, and JKKN gives 1885 while TRX gives 1866. |
| 54 | A Malaysian feature states Johor laksa is made with spageti, ikan parang, kembung and shrimp. | technique | yes | "LAKSA Johor menggunakan spageti bagi laksanya sementara ikan parang, kembung serta isi udang pula digunakan sebagai bahan utama membuat kuah." | s15-kosmo-laksa-johor | A bylined newspaper feature, not a register; no primary court record. |
| 55 | Johor's heritage foundation director said the origin of Johor laksa remains unresolved because several theories exist. | identity | yes | "Menjelaskan mengenai sejarah laksa Johor itu, Pengarah Yayasan Warisan Johor, Sharil Nizam Abdul Rahim berkata" | s15-kosmo-laksa-johor | The quoted span is the attribution clause; the "several theories" statement follows it. |
| 56 | The palace story for Johor runs: Sultan Abu Bakar went to Italy, found spageti bolognese, and had it adapted. | trade | yes | "Tuanku Sultan Abu Bakar berangkat ke Itali dan menemukan makanan yang menggunakan spageti iaitu spageti bolognese." | s15-kosmo-laksa-johor | A legend as told by a heritage foundation; no year stated, and it conflicts with JKKN's 1885 and TRX's 1866. |
| 57 | Laksa Bogor was announced as Indonesian national intangible cultural heritage on 6 November 2026, after provincial listing on 3 February 2026. | record | yes | "Kementerian Kebudayaan Republik Indonesia mengumumkan hasil penetapan WBTb Indonesia termin ketiga" | s16-rri-laksa-bogor-wbtb | The WBTb legal record was not read; the announcement date is the report's, not the gazette's. |
| 58 | A named Bogor variant, Laksa Gang Aut, has operated since 1990 with oncom merah, tofu, bihun, broth, daun kemangi and coconut milk. | record | yes | "Keberadaan Laksa Bogor juga menjadi bagian dari kekayaan kuliner yang terus diperkenalkan kepada masyarakat dan wisatawan." | s16-rri-laksa-bogor-wbtb | The locator is the article's opening clause on Bogor laksa's place in the culinary landscape; the 1990 and ingredient details follow in the same report. |
| 59 | The southern Thai dish khanom jeen nam ya phak dai is rice noodles with a fish curry sauce built on Krueang Gaeng Pak Dai with turmeric, lemongrass, galangal and chillies. | identity | yes | "based on the southern Thai curry paste Krueang Gaeng Pak Dai with turmeric, lemongrass, galangal, and chilis, and contains pounded fish." | s17-thai-khanom-jeen-nam-ya-phak-dai | Establishes an analogue only. The source makes no claim of descent from, or identity with, laksa. |
| 60 | That Thai dish is served with raw green beans, cucumber and bean sprouts, and its name marks it as southern Thai. | identity | yes | "The dish is typically served with a selection of raw vegetables such as green beans, cucumber, and bean sprouts." | s17-thai-khanom-jeen-nam-ya-phak-dai | The Thai name elements are glossed in the same entry: "Khanom Jeen ( ขนมจีน ) Fresh or fermented rice vermicelli". |
| 61 | A second southern Thai form, khanom jeen nam ya, exists without coconut milk, relying on galangal and pounded fish. | identity | yes | "Khanom Jeen Nam Ya" | s18-thai-khanom-jeen-nam-ya | A blog encyclopedia (S5); it supports the analogue's existence but not a lineage claim. |
| 62 | Singapore's national register lists the dish's origins as Peranakan or Straits Chinese, given Chinese rice noodles combined with Malay spice paste. | identity | yes | "The origin of this noodle dish as is known in Singapore is uncertain. It might possibly be a creation by the [Peranakans](https://www.nlb.gov.sg/main/article-detail?cmsuuid=1138ea9d-9dbe-4f09-9fef-ba2c7105eb91) or Straits Chinese, who have mixed Chinese and Malay/Indonesian heritage, given the inclusion of rice noodles, which is used by the Chinese, and spice paste by the Malays." | s22-nlb-infopedia-laksa | Explicitly uncertain; no date, place or cook named. |
| 63 | The Penang register's Malay entry describes Penang laksa as served with cucumber, salad leaves, egg, lime, petis (udang brain) and bird's eye chilli. | sensory | yes | "Laksa Penang yang terkenal dengan pelbagai rencah rasa dalam kuahnya, disajikan pula dengan hirisan timun, daun salad, telur, limau, petis (otak udang) dan cili padi." | s06-jkkn-laksa-penang-ms | The Malay capture is the same record; it establishes the register's bilingual practice, not a fact about the dish. |
| 64 | A Malaysian feature attributes the name laksa to National Geographic's ancient Persian word for noodles. | naming | yes | "According to National Geographic, the name, “laksa”, originates from an ancient Persian word that means “noodles”." | s20-fmt-culinary-curiosities | An attributed claim only; the same feature says numerous theories exist. |

## Gaps

**Primary dated records not obtained.**
- The **1391 Biluluk charter** (hanglaksa): the claim is reported in Kompas (s12), but the inscription itself was never read. `s12` glosses the word as "pembuat bihun" (maker of vermicelli), so it cannot be used to date the *soup*. The Indonesian heritage inventory `warisanbudaya.id` was unreachable from this host, so no WBTb record for laksa was read there.
- The **1846 *Journal of the Royal Geographical Society*** mention: surfaced repeatedly via Wikipedia/OED-derived leads but the primary page was not located or read. Nothing in this sheet depends on it.
- ***Kokkie Bitja* (1843)** and the 1903 *Groot Nieuw Volledig Oost-Indisch Kookboek*: cited as leads from a Phaidra dissertation on female culinary knowledge; neither cookbook was obtained or read, so no early-cookbook fact is asserted.
- The **official 1931 Singapore hawker committee report** (*Report of the Committee Appointed to Investigate the Hawker Question in Singapore*): `sgebooks.nl.sg` is blocked from this host (the tool reports the URL targets a private/internal address; curl returns HTTP 000, zero bytes). The 1931 Ng Chen fact rests on the NHB article (s06) instead.
- The **Penang gazettment** of asam laksa: a Bernama item (id 2555429, 11 May 2026) reports 28 foods gazetted under the Penang State Heritage Enactment 2011, but the page captured zero bytes and the gazette itself was not read. Not used.
- The **Johor gazette** for laksa Johor: only the 2016 * intention* in The Star (s14) was read; no gazette was retrieved.

**Origin question — unresolved by design.** No source read here names a single birthplace. The competing claims found, each attributed to its own speaker, are: (a) Penang/Peranakan intermarriage, 15th century — JKKN Penang (s01), Roots ICH-070 (s04), NLB (s22), IRHS (s10); (b) Chinese traders' arrival in Malacca, 15th century — Roots ICH-070 (s04), Culturepaedia (s21); (c) Johor palace / Sultan Abu Bakar and Italian spaghetti — JKKN Johor (s02, 1885), The Star (s14, undated), Kosmo (s15, bolognese), TRX (s19, 1866); (d) Java/Majapahit via the Biluluk charter — Kompas (s12). The 1885 vs 1866 date conflict between two Malaysian sources is recorded, not resolved.

**Lineage classification.** `noodle-soup` is supported: s10 states "Types of Laksa are generally classified based on the soup used in the recipe" and "Thick-textured rice noodles, also known as \"laksa noodles\" are most commonly used"; s05 calls laksa "noodles served in a curry-based soup"; s04 calls it "a spicy soup". `curry-spiced-stew` is *partly* supported for the coconut-milk forms only (s05 "curry-based soup", s10 "Laksa with coconut milk-based soup", s22 "rice noodles in curry or hot soup") and **is not** supported for the fish-stock/tamarind northern forms (s05, s19). No source was read that classifies laksa against the other Gustale lineage families (chili-condiment, fermented-batter, fermented-bean, filled-dough, flatbread, fried-dough-pastry, fried-rice-spread, preserved-fish, rice-pilaf, skewered-grilled-meat, stuffed-leaves, stuffed-pasta, wrapped-leaf). Jean Duruz's "Laksa Nation" (Bloomsbury Academic, 2019), cited in s22's bibliography, is the obvious next read for the academic treatment of this dish.

**Journey / directed movements.** The only transmission chain actually documented in a read source is *within* Singapore: Ng Juat Swee → Ng Chwee Seng → Marine Parade Laksa, 49 East Coast Road, 1963 (s21), with the Sungei Road 1956 stall (s22). No read source states a directed movement of laksa *between* two different places — the 15th-century Chinese migration claims (s01, s04, s21, s10) are stated as the dish's arrival/origin story without a named transmission, and s10 says it "It cannot be said which region in Southeast Asia is where Laksa first appeared because each Laksa has its own characteristics.". A Gustale `dish_journey_movement` row would therefore need a source beyond this corpus.

**Southern Thailand.** Only the two Thai entries (s17, s18) were found, both from a blog encyclopedia at S5. They document ขนมจีนน้ำยาปักษ์ใต้ and ขนมจีนน้ำยา as southern Thai rice-noodle fish curries. No Thai-language source (Thai PBS, สำนักงานพัฒนาพิงคนคร, Royal Thai Government gazette) was located or read, and no source connects either dish to laksa. No Thai *variant of laksa* was found; a `khanom jeen nam ya` → laksa lineage claim would be unsupported by this corpus.

**Indonesia beyond Riau and Bogor.** s08 covers only the Riau/Pulau Penyengat entry of the 344-page encyclopedia; the Jakarta/Betawi, Banjar, Palembang, Medan and Tangerang entries of that same book were not read. s10 names those variants but is a single paper's summary. `warisanbudaya.id` was unreachable, so no Indonesian national heritage record for any laksa variant was read.

**Other.** The NLB "Laksa Origins" article (2004) that English Wikipedia actually cites was not retrieved — the host returns HTTP 202 with a zero-byte body for every nlb.gov.sg URL. The s22 article (Joanna Tan, valid as of June 2022) is a different, later NLB piece. The byline of the RRI report (s16) was not visible in the captured body, so its tier is held conservatively at S3 rather than S2.

**Verification notes.** Every quote in the Facts table and in the ledger was checked verbatim against its cached capture by `grounded-citations/sources.py quote`, which normalises whitespace, case and markdown link markup and refuses any quote that is not literally present. The 2011 *Multicultural Performing Arts, Crafts, Festivals and Food of Penang* (USM) PDF returned HTTP 404 on every attempt and was removed rather than cited; the `s13`/`s15`/`s16`/`s17`/`s18`/`s20`/`s21`/`s22` captures are full fetched page text. The JKKN Sarawak entry's method section calls the dish "Mi Kolok" — an inconsistency in the register's own wording, recorded rather than smoothed over.
