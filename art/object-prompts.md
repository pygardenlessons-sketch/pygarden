# Промпти для об'єктів на ділянках

Кожна ділянка гри після відновлення показує свій об'єкт. Малюємо їх у ChatGPT
**у тому самому чаті, де вже є кущ троянд** — він зразок стилю.

## Як генерувати

1. Перше повідомлення в чаті (один раз):

```text
From now on, draw single garden objects for my game in EXACTLY the same style as the rose bush
image: bright warm hand-painted casual mobile game art, soft shading, glossy leaves, cozy and cute.
Rules for every object:
- one object (or a small group), centered, seen from the same slightly-top-down 3/4 angle;
- it will stand on a round patch of soil about as wide as the object, so its base is roughly oval
  and flat, with nothing sticking far out to the sides;
- fully transparent background, no ground plate, no drop shadow, no text, no letters, no frame;
- square 1024×1024, the object fills about 80% of the width.
Reply with the image only.
```

2. Далі — по одному рядку з таблиці нижче, наприклад:

```text
Object: a clump of red, yellow and pink tulips with long green leaves.
```

3. Збережи картинку як `art/objects/<файл>.png` (або `.webp`), де `<файл>` — назва з першого
   стовпця, наприклад `art/objects/beds-tulips.png`. Решту я підхоплю сам.

Об'єкти з позначкою **(велика)** стоять на великих ділянках — можна пишніше.

## Хвіртка

| Файл | Що в грі | Object |
|---|---|---|
| `gate-sign` | Табличка | a wooden signpost with a blank wooden board, wrapped in ivy and small flowers |
| `gate-lantern` | Ліхтар | an old-fashioned garden lamp post with a warm glowing lantern, small flowers at its base |
| `gate-mailbox` | Поштова скринька | a cute wooden mailbox with a little roof on a post, flowers around it |
| `gate-arch` | Квіткова арка | a small wooden arch covered in pink climbing roses |
| `gate-door` | Хвіртка (велика) | a small decorative wooden garden gate with two short fence pieces, covered in climbing flowers |

## Клумби

| Файл | Що в грі | Object |
|---|---|---|
| `beds-roses` | Троянди | ✅ вже є |
| `beds-beehive` | Вулик | a small painted wooden beehive with a few cute bees and flowers around it |
| `beds-tulips` | Тюльпани | a clump of red, yellow and pink tulips with long green leaves |
| `beds-sunflowers` | Соняшники | three tall sunflowers with big golden flowers |
| `beds-daisies` | Ромашки | a lush bush of white daisies with yellow centers |
| `beds-center` | Велика клумба (велика) | a large lush flower mound with mixed roses, peonies and hydrangeas |

## Город

| Файл | Що в грі | Object |
|---|---|---|
| `veg-barrel` | Бочка з водою | a wooden rain barrel full of water with a metal watering can beside it |
| `veg-carrots` | Морква | a row of carrots with leafy green tops, two pulled carrots lying in front |
| `veg-corn` | Кукурудза | a few corn plants with ripe yellow cobs |
| `veg-tomatoes` | Помідори | tomato plants tied to wooden stakes, with ripe red tomatoes |
| `veg-cucumbers` | Огірки | cucumber vines on a small wooden trellis with green cucumbers and yellow flowers |
| `veg-cabbage` | Капуста | several big round green cabbage heads |
| `veg-pumpkin` | Гарбуз (велика) | big orange pumpkins on a leafy vine with curly tendrils |

## Альтанка

| Файл | Що в грі | Object |
|---|---|---|
| `gazebo-chime` | Дзвіночок | a wooden post with a hanging wind chime of little bells and pipes |
| `gazebo-chairs` | Крісла | two cozy wooden garden chairs with soft cushions |
| `gazebo-teapot` | Чайник | a small round garden table with a teapot and two teacups |
| `gazebo-house` | Альтанка (велика) | a charming small wooden garden pavilion with a shingled roof and climbing flowers |
| `gazebo-books` | Книжки | a small wooden bench with a stack of old books and a cup of tea |
| `gazebo-plant` | Вазон | a large terracotta pot with a lush leafy plant |
| `gazebo-candles` | Свічки | a cluster of candles in small glass lanterns on flat stones, warm glow |

## Теплиця

| Файл | Що в грі | Object |
|---|---|---|
| `gh-thermometer` | Термометр | a wooden post with a big round garden thermometer, small seedling pots at its base |
| `gh-seedlings` | Розсада | a wooden tray of young green seedlings in small pots |
| `gh-cactus` | Кактус | a group of cute cacti in terracotta pots, one with a pink flower |
| `gh-pepper` | Перець | pepper plants with shiny red and yellow peppers |
| `gh-strawberry` | Полуниця | a strawberry plant with ripe red strawberries and white flowers |
| `gh-lemon` | Лимонне дерево (велика) | a small lemon tree in a big pot, with yellow lemons |
| `gh-eggplant` | Баклажани | eggplant plants with glossy purple eggplants |
| `gh-grapes` | Виноград | a grapevine on a small wooden trellis with bunches of purple grapes |

## Ставок

| Файл | Що в грі | Object |
|---|---|---|
| `pond-lilies` | Лілії | a small round wooden tub of water with pink water lilies and lily pads |
| `pond-ducks` | Качки (велика) | a mother duck with three fluffy yellow ducklings |
| `pond-fish` | Рибки | a small round stone basin of water with orange goldfish |
| `pond-boat` | Човник | a little wooden rowboat with oars, resting on the ground, flowers inside |
| `pond-frog` | Жаба | a cute green frog sitting on a mossy stone with a lily pad |
| `pond-reeds` | Очерет | a clump of cattails and tall reeds |
| `pond-snail` | Равлик | a friendly snail on a mossy log with tiny mushrooms |
| `pond-stones` | Камінці | a pile of smooth river stones with moss and tiny flowers |

## Комора

| Файл | Що в грі | Object |
|---|---|---|
| `pantry-baskets` | Кошики | woven baskets full of apples and vegetables |
| `pantry-honey` | Мед | jars of golden honey on a small wooden crate |
| `pantry-cans` | Консерви | a wooden crate with glass jars of jam and pickles |
| `pantry-cheese` | Сир | a wooden board with a big wheel of cheese, one slice cut |
| `pantry-bread` | Хліб | a wicker basket of fresh bread loaves |
| `pantry-potatoes` | Картопля | a burlap sack of potatoes with a few spilled in front |
| `pantry-garlic` | Часник | braids of garlic and onions hanging on a small wooden stand |
| `pantry-barrel` | Діжка (велика) | a big oak barrel with iron hoops and a wooden ladle |

## Майстерня

| Файл | Що в грі | Object |
|---|---|---|
| `ws-hammer` | Молоток | a tree stump with a hammer and a few nails |
| `ws-saw` | Пилка | a wooden sawhorse with a plank and a hand saw |
| `ws-wrench` | Ключ | a small wooden crate with wrenches, nuts and bolts |
| `ws-toolbox` | Скринька | an open red metal toolbox full of tools |
| `ws-screwdriver` | Викрутка | a wooden tool caddy with screwdrivers of different colors |
| `ws-gear` | Механізм | a small wooden water-wheel mechanism with brass gears |
| `ws-ladder` | Драбина (велика) | a wooden ladder leaning on a small wooden frame, a paint bucket beside it |

## Сад трав

| Файл | Що в грі | Object |
|---|---|---|
| `herb-mint` | М'ята | a lush bush of fresh mint |
| `herb-balm` | Меліса | a bushy lemon balm plant with bright green leaves |
| `herb-lavender` | Лаванда | a round lavender bush with purple flower spikes |
| `herb-labels` | Таблички | three herb pots with small blank wooden labels on sticks |
| `herb-dill` | Кріп | tall feathery dill with yellow umbrella-shaped flowers |
| `herb-ladybug` | Сонечко | a small leafy plant with big leaves and three cute ladybugs on them |
| `herb-butterflies` | Метелики (велика) | a flowering bush with purple blossoms and several colorful butterflies |

## Пасіка

| Файл | Що в грі | Object |
|---|---|---|
| `api-hive` | Вулик (велика) | a group of three painted wooden beehives |
| `api-bees` | Рій | a flowering shrub with a small swarm of cute bees flying around it |
| `api-flowers` | Квіти | a bush of bright orange and yellow marigolds |
| `api-honey-jar` | Банка меду | a big jar of honey with a wooden honey dipper, standing on a stump |
| `api-gloves` | Рукавиці | a beekeeper hat with a veil and a pair of gloves on a small wooden stool |
| `api-clover` | Конюшина | a patch of clover with pink and white flowers |

## Фруктовий сад

| Файл | Що в грі | Object |
|---|---|---|
| `orch-apple` | Яблуня | a small young apple tree with red apples |
| `orch-pear` | Груша | a small young pear tree with yellow pears |
| `orch-cherry` | Вишня | a small young cherry tree with bunches of red cherries |
| `orch-peach` | Персик | a small young peach tree with peaches |
| `orch-blueberry` | Лохина | a blueberry bush full of blue berries |
| `orch-squirrel` | Білка (велика) | a cute squirrel sitting on a tree stump with acorns and nuts |

## Будиночок садівника

| Файл | Що в грі | Object |
|---|---|---|
| `home-house` | Будиночок (велика) | a cute little wooden playhouse with a red roof and a window flower box |
| `home-dog` | Песик | a friendly dog lying on a cushion with a food bowl beside it |
| `home-cat` | Кіт | a cat curled up asleep in a wicker basket |
| `home-kite` | Повітряний змій | a colorful kite on a short pole with its tail waving |
| `home-rainbow` | Веселка | a small garden sprinkler spraying mist with a little rainbow in it |
