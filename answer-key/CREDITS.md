# Credits for the photographs in the answer key

Every photograph in the answer key is free to use and to edit: a file on
Wikimedia Commons whose licence is **CC0 1.0** (the public domain dedication)
or **public domain**. None of them is from a stock photo agency or from a
puzzle site.

The files live in `tools/answer-key/real/<id>/photo.jpg`. They were downloaded
from Wikimedia Commons and reduced to 1920 pixels wide with an area average
(Pillow, quality 95). The generator copies them into the answer key unchanged;
the edits in the pairs are made there, by code.

To fetch them again:

```
tools/answer-key/.venv/bin/python tools/answer-key/fetch-real-photos.py
```

The script checks the SHA-1 of every download against the one Wikimedia
Commons lists, so a photo that changed on Commons is caught at once.

## The photographs of Part R (the six real-photo pairs)

| Pair | Photograph | File page | Author | Licence | Commons SHA-1 of the original | SHA-1 of the stored photo |
| --- | --- | --- | --- | --- | --- | --- |
| `img-29-real-street` | People crossing street (Unsplash), New York | https://commons.wikimedia.org/wiki/File:People_crossing_street_(Unsplash).jpg | Mike Petrucci | CC0 1.0 | `96c5bdd0a92066dc860cf917ddcee449dbb24097` | `330ca94da922ecdab549b7997a9c65bb2759f588` |
| `img-30-real-room` | The living room that needs houseplants | https://commons.wikimedia.org/wiki/File:The_living_room_that_needs_houseplants.jpg | Lo | CC0 1.0 | `ebd65b07147c793b5136e81710943c64d0b0ebbf` | `cc9e88b8b7fc903b69cb56b1fafdb291b7b20121` |
| `img-31-real-table` | Kitchen table (Unsplash) | https://commons.wikimedia.org/wiki/File:Kitchen_table_(Unsplash).jpg | Clem Onojeghuo | CC0 1.0 | `c8161a5538ee5b189c848dbf9e7e7f3444647ef0` | `7ae129bc16131faa014a0e9d69ac7eaf6cf3b8e8` |
| `img-32-real-landscape` | Boathouse on a mountain lake (Unsplash) | https://commons.wikimedia.org/wiki/File:Boathouse_on_a_mountain_lake_(Unsplash).jpg | Luca Bravo | CC0 1.0 | `1fb82ca2abf79e7bb150c3086ed13ac5a2563f9f` | `a59084bbdfa834b642965b61b3d765e5e1c5c6e5` |
| `img-33-real-sign` | Sang Lung Bakery shop sign, Hong Kong | https://commons.wikimedia.org/wiki/File:Sang_Lung_Bakery_shop_sign.jpg | Andy Li | CC0 1.0 | `5d1f95a0174cab821a367db6ce52be90dcc32977` | `e63cbf05dbbcc5063e1d52ac11876fc7de5789b1` |
| `img-34-real-market` | Fish stall in Bolton Market | https://commons.wikimedia.org/wiki/File:Fish_stall_in_Bolton_Market.jpg | Rathfelder | CC0 1.0 | `1b4e24964ae210506d8014925c48bfeffd5c29e9` | `093c337b069e379b8362c311d3a4411bc82ca81b` |

CC0 1.0: <http://creativecommons.org/publicdomain/zero/1.0/deed.en>

Four of the six photographs come from Unsplash through Wikimedia Commons
(Unsplash's own licence lets anyone use the photos free, including for
commercial use, without permission). The other two were released to the
public domain by their authors.

People are in some of the pictures: shoppers in the street, the fishmonger and
her customers in the market, the bakery's staff behind the counter. They are
photographs of public places and of people at work, taken for Wikimedia
Commons and given away under CC0; nothing in the answer key is published with
any of them.

## The photographs of Stage 10 Part F (the four pairs of the labels at Low)

| Pair | Photograph | File page | Author | Licence | Commons SHA-1 of the original | SHA-1 of the stored photo |
| --- | --- | --- | --- | --- | --- | --- |
| `img-36-real-group-retouch` | Black Watch group photo at statue | https://commons.wikimedia.org/wiki/File:Black_Watch_group_photo_at_statue.jpg | Rose Abrams | CC0 1.0 | `c7417f61a15996137f7ca13c1704269df75435c4` | `a59a01c6800be7dec109b92740c884fe8435623f` |
| `img-37-real-waterfall-clone` | Waterfall in forest | https://commons.wikimedia.org/wiki/File:Waterfall_in_forest.jpg | Teadrinker (Martin Eklund) | CC0 1.0 | `72199e59ea85cbbda75818b680253fca16799efe` | `18b1409d614f237ac6190de4ed69fcb62b5c2810` |
| `img-38-real-map-road` | USGS topographic map, Michigan, Wyandotte quadrangle (278613), 1906, 1-62500 | https://commons.wikimedia.org/wiki/File:USGS_topographic_map,_Michigan,_Wyandotte_quadrangle_(278613),_1906,_1-62500.jpg | USGS | Public domain | `1e6aad7604b169cf617975b10ddf984a1512749c` | `b2686424b0635a45b85ea396f9e55eadfd512e7a` |
| `img-39-real-clear-sky` | Boathouse on a mountain lake (Unsplash) | https://commons.wikimedia.org/wiki/File:Boathouse_on_a_mountain_lake_(Unsplash).jpg | Luca Bravo | CC0 1.0 | `1fb82ca2abf79e7bb150c3086ed13ac5a2563f9f` | the same photo as `img-32-real-landscape` (`a59084bbdfa834b642965b61b3d765e5e1c5c6e5`) |

The first three photographs come from the real-world tests of October 2026 (the
scratch pairs "G2"), whose sources were cleared then. The fourth is the same
photograph as `img-32-real-landscape`.

Wikimedia refused the **original** files of the first three with "429 Too Many
Requests" when they were fetched (2026-11-19) and asked for a thumbnail
instead, so the **thumbnail at 1920 pixels wide** (a size Wikimedia lists) was
taken and checked against the SHA-1 in `tools/answer-key/fetch-real-photos.py`.
The stored photo is the same picture at the same width as the others.

## The photographs of Stage 5 Part E (the first two real photos)

| Pair | Photograph | File page | Author | Licence | Commons SHA-1 of the original | In the repo |
| --- | --- | --- | --- | --- | --- | --- |
| `img-real-01` | Mountain landscape near Los Silos, Tenerife | https://commons.wikimedia.org/wiki/File:Mountain_landscape_near_Los_Silos,_Tenerife,_Canary_Islands,_Spain_01.jpg | Novoklimov | CC0 1.0 | `eb0336441892e238fbe443a515ff5c6671357363` | `tools/answer-key/real/img-real-01/photo.jpg` |
| `img-real-02` | Alone in the unspoilt wilderness (Unsplash) | https://commons.wikimedia.org/wiki/File:Alone_in_the_unspoilt_wilderness_(Unsplash).jpg | David Marcu | CC0 1.0 | `d9eeca725f9abb3848cd8dbc25e3fade43213b81` | `tools/answer-key/real/img-real-02/photo.jpg` |

These two are kept exactly as they were downloaded from Wikimedia Commons; the
generator only re-saves them.
