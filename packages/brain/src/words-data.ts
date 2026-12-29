import type { Biome } from "./biomes.ts";
import type { Form } from "./evolution.ts";
import type { Word, WordKind } from "./words.ts";
import type { ActionTag } from "./world.ts";

/*
 * The words visitors can pick from. Each one is checked: nothing rude, nothing that becomes
 * rude in any sentence it fits. Add to it freely: a test checks every entry (unique ids, a
 * kind, known tags), and words for things the pet can't do yet are how wishes begin.
 *
 * `activity` links a word to what the pet does: an existing action id ("swim") for things it
 * can do now, and otherwise the word's own id, so when an update adds an action or object with
 * that id, wishes for it are granted.
 */

/** "build a snowman" → "build-a-snowman" */
function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

interface Extra {
  readonly biome?: Biome;
  readonly emoji?: string;
  readonly activity?: string;
}

function word(kind: WordKind, text: string, tags: readonly ActionTag[], extra: Extra = {}): Word {
  // Things to do and to have keep plain ids (a wish's id is what an update adds to grant it);
  // the rest are prefixed, so "the snow" the place and "the snow" the weather don't clash.
  const plain = slug(text);
  const id = kind === "activity" || kind === "thing" ? plain : `${kind}-${plain}`;
  return { id, text, kind, tags, ...extra, activity: extra.activity ?? plain };
}

const act = (text: string, tags: readonly ActionTag[], extra?: Extra) =>
  word("activity", text, tags, extra);
const thing = (text: string, tags: readonly ActionTag[], extra?: Extra) =>
  word("thing", text, tags, extra);

const ACTIVITIES: readonly Word[] = [
  // Things it already does (linked to their actions).
  act("go swimming", ["clean", "play"], { emoji: "🏊", activity: "swim" }),
  act("go fishing", ["play", "food"], { emoji: "🎣", activity: "fish" }),
  act("go rowing", ["play", "explore"], { emoji: "🚣", activity: "row" }),
  act("splash in puddles", ["play"], { emoji: "💦", activity: "puddles" }),
  act("play in the snow", ["play"], { biome: "snow", emoji: "❄️", activity: "snow" }),
  act("play with your ball", ["play"], { emoji: "⚽", activity: "play" }),
  act("play hide and seek", ["play", "explore"], { emoji: "🙈", activity: "hide" }),
  act("take a nap", ["rest"], { emoji: "😴", activity: "nap" }),
  act("go camping", ["rest"], { emoji: "⛺", activity: "sleep" }),
  act("sit and watch the world", ["rest"], { emoji: "🪑", activity: "sit" }),
  act("go for a wander", ["explore"], { emoji: "🚶", activity: "wander" }),
  act("go exploring", ["explore"], { emoji: "🧭", activity: "journey" }),
  act("look around the town", ["explore"], { biome: "town", emoji: "🏘️", activity: "explore" }),
  act("chat with the birds", ["social"], { emoji: "🐦", activity: "chat" }),
  act("have a bath", ["clean"], { emoji: "🛁", activity: "bathe" }),
  act("eat some berries", ["food"], { emoji: "🫐", activity: "eat" }),
  act("use your umbrella", ["rest"], { emoji: "☂️", activity: "umbrella" }),

  // In the snow.
  act("build a snowman", ["play"], { biome: "snow", emoji: "⛄" }),
  act("have a snowball fight", ["play", "social"], { biome: "snow", emoji: "❄️" }),
  act("go sledging", ["play"], { biome: "snow", emoji: "🛷" }),
  act("make snow angels", ["play"], { biome: "snow", emoji: "👼" }),
  act("build an igloo", ["play", "rest"], { biome: "snow", emoji: "🧊" }),
  act("go skiing", ["play", "explore"], { biome: "snow", emoji: "⛷️" }),
  act("go ice skating", ["play"], { biome: "snow", emoji: "⛸️" }),
  act("drink hot chocolate", ["food", "rest"], { emoji: "☕" }),
  act("look for penguins", ["explore", "social"], { biome: "snow", emoji: "🐧" }),

  // At the beach and the lakes.
  act("build a sandcastle", ["play"], { biome: "beach", emoji: "🏰", activity: "sandcastle" }),
  act("collect seashells", ["explore"], { biome: "beach", emoji: "🐚" }),
  act("skip stones", ["play"], { biome: "beach", emoji: "🪨" }),
  act("go surfing", ["play"], { biome: "beach", emoji: "🏄" }),
  act("go snorkelling", ["explore", "clean"], { biome: "lake", emoji: "🤿" }),
  act("build a raft", ["play", "explore"], { biome: "lake", emoji: "🛶" }),
  act("go sailing", ["explore", "play"], { biome: "lake", emoji: "⛵" }),
  act("look for crabs", ["explore"], { biome: "beach", emoji: "🦀" }),
  act("sunbathe with the lizards", ["rest"], { biome: "desert", emoji: "🦎" }),
  act("sunbathe", ["rest"], { biome: "beach", emoji: "😎" }),
  act("feed the ducks", ["social"], { biome: "lake", emoji: "🦆" }),
  act("have a water fight", ["play", "social"], { emoji: "🔫" }),

  // In the forest.
  act("climb a tree", ["play", "explore"], { biome: "forest", emoji: "🌳" }),
  act("build a treehouse", ["play", "rest"], { biome: "forest", emoji: "🛖" }),
  act("pick mushrooms", ["food", "explore"], { biome: "forest", emoji: "🍄" }),
  act("go on a nature walk", ["explore"], { biome: "forest", emoji: "🥾" }),
  act("look for frogs", ["explore", "social"], { biome: "forest", emoji: "🐸" }),
  act("make a den", ["play", "rest"], { biome: "forest", emoji: "🪵" }),
  act("swing from a vine", ["play"], { biome: "forest", emoji: "🌿" }),
  act("watch the squirrels", ["social", "rest"], { biome: "forest", emoji: "🐿️" }),
  act("chase the rabbits", ["play"], { biome: "forest", emoji: "🐇" }),
  act("watch the deer", ["explore", "rest"], { biome: "forest", emoji: "🦌" }),
  act("go bird watching", ["social", "explore"], { emoji: "🔭" }),

  // In the desert.
  act("ride a camel", ["explore"], { biome: "desert", emoji: "🐪" }),
  act("climb a sand dune", ["explore", "play"], { biome: "desert", emoji: "🏜️" }),
  act("look for fossils", ["explore"], { biome: "desert", emoji: "🦴" }),
  act("find an oasis", ["explore", "clean"], { biome: "desert", emoji: "🌴" }),
  act("go sandboarding", ["play"], { biome: "desert", emoji: "🏂" }),

  // In town.
  act("visit the bakery", ["food", "social"], { biome: "town", emoji: "🥐" }),
  act("go to the market", ["food", "social"], { biome: "town", emoji: "🧺" }),
  act("go to the library", ["rest", "explore"], { biome: "town", emoji: "📚" }),
  act("visit a museum", ["explore"], { biome: "town", emoji: "🏛️" }),
  act("watch a film", ["rest"], { biome: "town", emoji: "🎬" }),
  act("go to a party", ["social", "play"], { emoji: "🎉" }),
  act("make new friends", ["social"], { emoji: "🤝" }),
  act("visit the neighbours", ["social"], { biome: "town", emoji: "🏡" }),

  // Food.
  act("bake a cake", ["food"], { emoji: "🎂" }),
  act("have a picnic", ["food", "social"], { emoji: "🧺" }),
  act("make pancakes", ["food"], { emoji: "🥞" }),
  act("eat ice cream", ["food"], { emoji: "🍦" }),
  act("make soup", ["food"], { emoji: "🍲" }),
  act("roast marshmallows", ["food", "rest"], { emoji: "🔥" }),
  act("eat a pizza", ["food"], { emoji: "🍕" }),
  act("make a sandwich", ["food"], { emoji: "🥪" }),
  act("pick apples", ["food", "explore"], { emoji: "🍎" }),
  act("eat a watermelon", ["food"], { emoji: "🍉" }),
  act("make a smoothie", ["food"], { emoji: "🥤" }),
  act("bake cookies", ["food"], { emoji: "🍪" }),
  act("have a tea party", ["food", "social"], { emoji: "🫖" }),
  act("grow vegetables", ["food"], { emoji: "🥕" }),

  // Making things.
  act("paint a picture", ["play", "rest"], { emoji: "🎨" }),
  act("draw a map", ["explore"], { emoji: "🗺️" }),
  act("write a poem", ["rest"], { emoji: "📝" }),
  act("build a fort", ["play"], { emoji: "🏯" }),
  act("make a kite", ["play"], { emoji: "🪁" }),
  act("plant a garden", ["rest"], { emoji: "🌻" }),
  act("grow flowers", ["rest"], { emoji: "🌷" }),
  act("make a flower crown", ["play"], { emoji: "💐" }),
  act("knit a scarf", ["rest"], { emoji: "🧣" }),
  act("make pottery", ["play", "rest"], { emoji: "🏺" }),
  act("build a robot", ["play"], { emoji: "🤖" }),
  act("make a time capsule", ["explore"], { emoji: "⏳" }),
  act("decorate a tree", ["play"], { emoji: "🎄" }),
  act("carve a pumpkin", ["play"], { emoji: "🎃" }),

  // Music and play.
  act("sing a song", ["play", "social"], { emoji: "🎤" }),
  act("play the drums", ["play"], { emoji: "🥁" }),
  act("play the guitar", ["play"], { emoji: "🎸" }),
  act("learn the piano", ["play"], { emoji: "🎹" }),
  act("dance", ["play"], { emoji: "💃" }),
  act("have a dance party", ["play", "social"], { emoji: "🪩" }),
  act("fly a kite", ["play"], { emoji: "🪁" }),
  act("play tag", ["play", "social"], { emoji: "🏃" }),
  act("juggle", ["play"], { emoji: "🤹" }),
  act("do a cartwheel", ["play"], { emoji: "🤸" }),
  act("blow bubbles", ["play"], { emoji: "🫧" }),
  act("jump on a trampoline", ["play"], { emoji: "🦘" }),
  act("go on a swing", ["play"], { emoji: "🛝" }),
  act("roll down a hill", ["play"], { emoji: "⛰️" }),
  act("play hopscotch", ["play"], { emoji: "🔢" }),
  act("solve a puzzle", ["play", "rest"], { emoji: "🧩" }),
  act("play chess", ["play", "rest"], { emoji: "♟️" }),
  act("play cards", ["play", "social"], { emoji: "🃏" }),
  act("learn a magic trick", ["play"], { emoji: "🪄" }),
  act("put on a show", ["play", "social"], { emoji: "🎭" }),
  act("tell jokes", ["social", "play"], { emoji: "😂" }),
  act("tell stories", ["social", "rest"], { emoji: "📖" }),

  // Getting about.
  act("go on an adventure", ["explore"], { emoji: "🗺️" }),
  act("climb a mountain", ["explore"], { emoji: "🏔️" }),
  act("explore a cave", ["explore"], { emoji: "🦇" }),
  act("look for treasure", ["explore"], { emoji: "💰" }),
  act("go for a run", ["play"], { emoji: "🏃" }),
  act("ride a bike", ["play", "explore"], { emoji: "🚲" }),
  act("ride a skateboard", ["play"], { emoji: "🛹" }),
  act("ride a hot air balloon", ["explore"], { emoji: "🎈" }),
  act("fly a plane", ["explore"], { emoji: "✈️" }),
  act("take a train ride", ["explore", "rest"], { emoji: "🚂", activity: "ride-the-train" }),
  act("go to space", ["explore"], { emoji: "🚀" }),
  act("visit the moon", ["explore"], { emoji: "🌙" }),
  act("walk all the way round the planet", ["explore"], { emoji: "🌍" }),
  act("follow a rainbow", ["explore"], { emoji: "🌈" }),
  act("go on a treasure hunt", ["explore", "play"], { emoji: "🧭" }),

  // Quiet times.
  act("go stargazing", ["rest", "explore"], { emoji: "🌌" }),
  act("watch the sunset", ["rest"], { emoji: "🌅" }),
  act("watch the sunrise", ["rest"], { emoji: "🌄" }),
  act("watch the clouds", ["rest"], { emoji: "☁️" }),
  act("read a book", ["rest"], { emoji: "📖" }),
  act("have a lie-in", ["rest"], { emoji: "🛏️" }),
  act("do some yoga", ["rest"], { emoji: "🧘" }),
  act("listen to the rain", ["rest"], { emoji: "🌧️" }),
  act("have a cosy night in", ["rest"], { emoji: "🕯️" }),
  act("lie in a hammock", ["rest"], { emoji: "🏝️" }),
  act("sit by a campfire", ["rest", "social"], { emoji: "🔥" }),

  // Keeping clean.
  act("brush your fur", ["clean"], { emoji: "🪮" }),
  act("take a bubble bath", ["clean", "rest"], { emoji: "🛁" }),
  act("run through a sprinkler", ["clean", "play"], { emoji: "💧" }),
  act("stand under a waterfall", ["clean"], { emoji: "🌊" }),
  act("go to a spa", ["clean", "rest"], { emoji: "🧖" }),

  // Friends.
  act("pet a cat", ["social"], { emoji: "🐈" }),
  act("play with a dog", ["social", "play"], { emoji: "🐕" }),
  act("befriend a fox", ["social"], { emoji: "🦊" }),
  act("talk to the fish", ["social"], { emoji: "🐟" }),
  act("give someone a hug", ["social"], { emoji: "🤗" }),
  act("write a letter", ["social"], { emoji: "✉️" }),
  act("throw a birthday party", ["social", "food"], { emoji: "🎂" }),
  act("meet another wubbo", ["social"], { emoji: "💚" }),
];

const THINGS: readonly Word[] = [
  // Buildings.
  thing("a castle", ["explore"], { emoji: "🏰", activity: "castle" }),
  thing("a treehouse", ["play", "rest"], { emoji: "🛖" }),
  thing("a lighthouse", ["explore"], { emoji: "🗼" }),
  thing("a windmill", ["explore"], { emoji: "🌬️" }),
  thing("a bakery", ["food", "social"], { emoji: "🥐" }),
  thing("an ice cream shop", ["food"], { emoji: "🍦" }),
  thing("a café", ["food", "social"], { emoji: "☕" }),
  thing("a library", ["rest"], { emoji: "📚" }),
  thing("a museum", ["explore"], { emoji: "🏛️" }),
  thing("a cinema", ["rest"], { emoji: "🎬" }),
  thing("a theatre", ["social", "play"], { emoji: "🎭" }),
  thing("a market", ["food", "social"], { emoji: "🧺" }),
  thing("a school", ["social"], { emoji: "🏫" }),
  thing("a clock tower", ["explore"], { emoji: "🕰️" }),
  thing("a farm", ["food"], { emoji: "🚜" }),
  thing("a barn", ["rest"], { emoji: "🛖" }),
  thing("an observatory", ["explore", "rest"], { emoji: "🔭" }),
  thing("a cabin", ["rest"], { emoji: "🏠" }),
  thing("an igloo", ["rest", "play"], { emoji: "🧊" }),
  thing("a beach hut", ["rest"], { emoji: "🏖️" }),
  thing("a boat house", ["play"], { emoji: "⛵" }),
  thing("a spa", ["clean", "rest"], { emoji: "🧖" }),
  thing("a swimming pool", ["clean", "play"], { emoji: "🏊" }),
  thing("a bandstand", ["play", "social"], { emoji: "🎺" }),
  thing("a fire station", ["social"], { emoji: "🚒" }),
  thing("a post office", ["social"], { emoji: "📮" }),
  thing("a train station", ["explore"], { emoji: "🚉", activity: "ride-the-train" }),
  thing("a pyramid", ["explore"], { emoji: "🔺" }),
  thing("a temple", ["explore", "rest"], { emoji: "⛩️" }),

  // Fun.
  thing("a playground", ["play"], { emoji: "🛝" }),
  thing("a swing", ["play"], { emoji: "🪢" }),
  thing("a slide", ["play"], { emoji: "🛝" }),
  thing("a trampoline", ["play"], { emoji: "🦘" }),
  thing("a maze", ["play", "explore"], { emoji: "🌀" }),
  thing("an ice rink", ["play"], { emoji: "⛸️" }),
  thing("a funfair", ["play", "social"], { emoji: "🎡" }),
  thing("a roller coaster", ["play"], { emoji: "🎢" }),
  thing("a ferris wheel", ["play"], { emoji: "🎡" }),
  thing("a skate park", ["play"], { emoji: "🛹" }),
  thing("a zip line", ["play", "explore"], { emoji: "🧗" }),
  thing("a sandpit", ["play"], { emoji: "⛱️" }),
  thing("a ball pit", ["play"], { emoji: "🔴" }),
  thing("a bouncy castle", ["play"], { emoji: "🏰" }),
  thing("a treasure chest", ["explore"], { emoji: "💰" }),
  thing("a hot air balloon", ["explore"], { emoji: "🎈" }),
  thing("a rocket", ["explore"], { emoji: "🚀" }),
  thing("a train", ["explore"], { emoji: "🚂", activity: "ride-the-train" }),
  thing("a sailing boat", ["explore", "play"], { emoji: "⛵" }),
  thing("a submarine", ["explore"], { emoji: "🌊" }),
  thing("a kite", ["play"], { emoji: "🪁" }),
  thing("a piano", ["play"], { emoji: "🎹" }),
  thing("a stage", ["play", "social"], { emoji: "🎤" }),

  // Nature.
  thing("a waterfall", ["clean", "explore"], { emoji: "🌊" }),
  thing("a river", ["explore", "clean"], { emoji: "🏞️" }),
  thing("a pond", ["clean", "rest"], { emoji: "🪷" }),
  thing("a volcano", ["explore"], { emoji: "🌋" }),
  thing("a cave", ["explore"], { emoji: "🦇" }),
  thing("a mountain", ["explore"], { emoji: "🏔️" }),
  thing("a big hill", ["play", "explore"], { emoji: "⛰️" }),
  thing("a giant tree", ["explore", "rest"], { emoji: "🌳" }),
  thing("a flower field", ["rest"], { emoji: "🌼" }),
  thing("a sunflower field", ["rest"], { emoji: "🌻" }),
  thing("an orchard", ["food"], { emoji: "🍎" }),
  thing("a pumpkin patch", ["food", "play"], { emoji: "🎃" }),
  thing("a vegetable garden", ["food"], { emoji: "🥕" }),
  thing("a mushroom ring", ["explore"], { emoji: "🍄" }),
  thing("a bamboo forest", ["explore"], { emoji: "🎋" }),
  thing("a cherry blossom tree", ["rest"], { emoji: "🌸" }),
  thing("an island", ["explore"], { emoji: "🏝️" }),
  thing("a coral reef", ["explore"], { emoji: "🪸" }),
  thing("a geyser", ["explore"], { emoji: "♨️" }),
  thing("a glacier", ["explore"], { emoji: "🧊" }),
  thing("a rainbow", ["rest"], { emoji: "🌈" }),
  thing("the northern lights", ["rest", "explore"], { emoji: "🌌" }),
  thing("shooting stars", ["rest"], { emoji: "🌠" }),
  thing("a full moon", ["rest"], { emoji: "🌕" }),

  // Animals.
  thing("dogs", ["social", "play"], { emoji: "🐕" }),
  // The animals that roam the planet: a word for them means going to see them.
  thing("cats", ["social"], { emoji: "🐈", activity: "pet-a-cat" }),
  thing("rabbits", ["social"], { emoji: "🐇", activity: "chase-the-rabbits" }),
  thing("deer", ["social"], { emoji: "🦌", activity: "watch-the-deer" }),
  thing("foxes", ["social"], { emoji: "🦊", activity: "befriend-a-fox" }),
  thing("owls", ["social"], { emoji: "🦉" }),
  thing("frogs", ["social"], { emoji: "🐸" }),
  thing("ducks", ["social"], { emoji: "🦆" }),
  thing("swans", ["social"], { emoji: "🦢" }),
  thing("fish", ["social", "food"], { emoji: "🐟" }),
  thing("crabs", ["social"], { emoji: "🦀", activity: "look-for-crabs" }),
  thing("turtles", ["social"], { emoji: "🐢" }),
  thing("penguins", ["social"], { emoji: "🐧", activity: "look-for-penguins" }),
  thing("polar bears", ["social"], { emoji: "🐻‍❄️" }),
  thing("camels", ["social", "explore"], { emoji: "🐪" }),
  thing("lizards", ["social"], { emoji: "🦎", activity: "sunbathe-with-the-lizards" }),
  thing("butterflies", ["rest"], { emoji: "🦋" }),
  thing("fireflies", ["rest"], { emoji: "✨" }),
  thing("bees", ["food"], { emoji: "🐝" }),
  thing("squirrels", ["social"], { emoji: "🐿️" }),
  thing("hedgehogs", ["social"], { emoji: "🦔" }),
  thing("dolphins", ["social", "play"], { emoji: "🐬" }),
  thing("whales", ["social"], { emoji: "🐋" }),
  thing("horses", ["social", "explore"], { emoji: "🐴" }),
  thing("sheep", ["social"], { emoji: "🐑" }),
  thing("chickens", ["social", "food"], { emoji: "🐔" }),
  thing("cows", ["social"], { emoji: "🐄" }),
  thing("pigs", ["social"], { emoji: "🐖" }),
  thing("a pet friend", ["social"], { emoji: "🐾" }),
  thing("other wubbos", ["social"], { emoji: "💚" }),
  thing("a dragon", ["explore"], { emoji: "🐉" }),
  thing("a unicorn", ["explore"], { emoji: "🦄" }),

  // Little things.
  thing("a campfire", ["rest", "social"], { emoji: "🔥" }),
  thing("a bench", ["rest"], { emoji: "🪑" }),
  thing("a hammock", ["rest"], { emoji: "🏝️" }),
  thing("lanterns", ["rest"], { emoji: "🏮" }),
  thing("fairy lights", ["rest"], { emoji: "✨" }),
  thing("a fountain", ["clean", "rest"], { emoji: "⛲" }),
  thing("a statue", ["explore"], { emoji: "🗿" }),
  thing("a well", ["clean"], { emoji: "🪣" }),
  thing("a bridge", ["explore"], { emoji: "🌉" }),
  thing("a picnic table", ["food", "social"], { emoji: "🧺" }),
  thing("a tent", ["rest"], { emoji: "⛺" }),
  thing("a snowman", ["play"], { emoji: "⛄" }),
  thing("a sandcastle", ["play"], { emoji: "🏰", activity: "sandcastle" }),
  thing("a scarecrow", ["play"], { emoji: "🌾" }),
  thing("a totem pole", ["explore"], { emoji: "🪵" }),
  thing("a signpost", ["explore"], { emoji: "🪧" }),
  thing("a mailbox", ["social"], { emoji: "📫" }),
  thing("a telescope", ["explore", "rest"], { emoji: "🔭" }),
  thing("a bird feeder", ["social"], { emoji: "🐦" }),
  thing("a beehive", ["food"], { emoji: "🍯" }),
  thing("flowers", ["rest"], { emoji: "🌷" }),
  thing("more trees", ["rest"], { emoji: "🌲" }),
  thing("more berries", ["food"], { emoji: "🫐" }),
  thing("more springs", ["clean"], { emoji: "💧" }),
  thing("more bird trees", ["social"], { emoji: "🐦" }),
];

const here = (text: string, tags: readonly ActionTag[], extra?: Extra) =>
  word("here", text, tags, extra);

/** Things already in its world, for "doesn't like" (linked to what they mean to it). */
const HERE: readonly Word[] = [
  here("the rain", ["play"], { emoji: "🌧️", activity: "puddles" }),
  here("the snow", ["play"], { biome: "snow", emoji: "❄️", activity: "snow" }),
  here("the umbrella", ["rest"], { emoji: "☂️", activity: "umbrella" }),
  here("the boat", ["play", "explore"], { emoji: "🚣", activity: "row" }),
  here("the long grass", ["play"], { emoji: "🌾", activity: "hide" }),
  here("the cottages", ["explore"], { biome: "town", emoji: "🏘️", activity: "explore" }),
  here("the birds", ["social"], { emoji: "🐦", activity: "chat" }),
  here("the lakes", ["clean", "play"], { emoji: "🏞️", activity: "swim" }),
  here("the ball", ["play"], { emoji: "⚽", activity: "play" }),
  here("the bowl", ["food"], { emoji: "🥣", activity: "eat" }),
  here("the tub", ["clean"], { emoji: "🛁", activity: "bathe" }),
  here("naps", ["rest"], { emoji: "😴", activity: "nap" }),
  here("camping", ["rest"], { emoji: "⛺", activity: "sleep" }),
  here("fishing", ["play", "food"], { emoji: "🎣", activity: "fish" }),
  here("exploring", ["explore"], { emoji: "🧭", activity: "journey" }),
  here("swimming", ["clean", "play"], { emoji: "🏊", activity: "swim" }),
  here("wandering about", ["explore"], { emoji: "🚶", activity: "wander" }),
  here("sitting around", ["rest"], { emoji: "🪑", activity: "sit" }),
  here("berries", ["food"], { emoji: "🫐", activity: "eat" }),
  here("baths", ["clean"], { emoji: "🛁", activity: "bathe" }),
  here("puddles", ["play"], { emoji: "💦", activity: "puddles" }),
  here("hide and seek", ["play", "explore"], { emoji: "🙈", activity: "hide" }),
];

const place = (text: string, biome: Biome | undefined, emoji: string) =>
  word("place", text, [], { emoji, ...(biome ? { biome } : {}) });

const PLACES: readonly Word[] = [
  place("the town", "town", "🏘️"),
  place("the forest", "forest", "🌲"),
  place("the deep forest", "forest", "🌳"),
  place("the beach", "beach", "🏖️"),
  place("the lake", "lake", "🏞️"),
  place("the big lake", "lake", "🌊"),
  place("the desert", "desert", "🏜️"),
  place("the snow", "snow", "❄️"),
  place("the north pole", "snow", "🧭"),
  place("the south pole", "snow", "🐧"),
  place("the middle of the town", "town", "📍"),
  place("the sky", undefined, "☁️"),
  place("every biome", undefined, "🌍"),
];

const compliment = (text: string, emoji: string) => word("compliment", text, [], { emoji });

const COMPLIMENTS: readonly Word[] = [
  compliment("cute", "🥰"),
  compliment("adorable", "😍"),
  compliment("fluffy", "☁️"),
  compliment("squishy", "🫠"),
  compliment("round", "🟢"),
  compliment("so soft", "🧸"),
  compliment("bouncy", "🏀"),
  compliment("brave", "🦁"),
  compliment("clever", "🧠"),
  compliment("funny", "😂"),
  compliment("kind", "💚"),
  compliment("sweet", "🍬"),
  compliment("lovely", "🌸"),
  compliment("wonderful", "🌟"),
  compliment("amazing", "🤩"),
  compliment("awesome", "😎"),
  compliment("cool", "🆒"),
  compliment("the best", "🏆"),
  compliment("a star", "⭐"),
  compliment("a superstar", "🌟"),
  compliment("a hero", "🦸"),
  compliment("a great explorer", "🧭"),
  compliment("a great swimmer", "🏊"),
  compliment("a good wubbo", "💚"),
  compliment("my favourite", "❤️"),
  compliment("delightful", "😊"),
  compliment("charming", "✨"),
  compliment("magical", "🪄"),
  compliment("sparkly", "✨"),
  compliment("cosy", "🧣"),
  compliment("precious", "💎"),
  compliment("cheerful", "😄"),
  compliment("friendly", "🤗"),
  compliment("gentle", "🕊️"),
  compliment("curious", "🔍"),
  compliment("adventurous", "🗺️"),
  compliment("playful", "🎈"),
  compliment("silly", "🤪"),
  compliment("wise", "🦉"),
  compliment("speedy", "💨"),
  compliment("strong", "💪"),
  compliment("lucky", "🍀"),
  compliment("happy", "😀"),
  compliment("smart", "🎓"),
  compliment("beautiful", "🌺"),
  compliment("the cutest thing ever", "🥹"),
  compliment("a ray of sunshine", "☀️"),
  compliment("doing great", "👍"),
  compliment("legendary", "🏅"),
  compliment("epic", "🔥"),
];

const topic = (text: string, tags: readonly ActionTag[], emoji: string) =>
  word("topic", text, tags, { emoji });

const TOPICS: readonly Word[] = [
  topic("thing to do", [], "⭐"),
  topic("food", ["food"], "🍽️"),
  topic("game", ["play"], "🎲"),
  topic("way to relax", ["rest"], "😌"),
  topic("way to get clean", ["clean"], "🫧"),
  topic("way to explore", ["explore"], "🧭"),
  topic("company", ["social"], "🐦"),
];

// Keep these ids stable when a wish ships. Adding a path grants the wish on startup.
// Features have no action id, so a suggestion can never turn into an activity nudge.
function feature(text: string, emoji: string, tags: readonly ActionTag[], path?: Form): Word {
  return { kind: "feature", id: "feature-" + slug(text), text, emoji, tags, feature: path };
}

const FEATURES: readonly Word[] = [
  feature("butterfly wings", "🦋", ["play", "explore"]),
  feature("a striped tail", "🐯", ["play"]),
  feature("a fluffy mane", "🦁", ["rest"]),
  feature("glowing spots", "✨", ["explore"]),
  feature("a heart marking", "💗", ["social"]),
  feature("fox ears", "🦊", ["explore"]),
  feature("a curly tail", "🌀", ["play"]),
  feature("a snowy belly", "❄️", ["clean", "rest"]),
  feature("a rainbow tuft", "🌈", ["play"]),
  feature("a mushroom cap", "🍄", ["explore"]),
  feature("a cherry blossom", "🌸", ["social"]),
  feature("little antlers", "🦌", ["explore"]),
  feature("whiskers", "🐱", ["social"]),
  feature("a silky coat", "🫧", ["clean"]),
  feature("a cinnamon swirl", "🍥", ["food"]),
  feature("a moon marking", "🌙", ["rest"]),
  feature("fin ears", "🐟", ["play", "clean"], "tide"),
  feature("a leaf sprout", "🌱", ["explore"], "bloom"),
  feature("sun freckles", "☀️", ["explore"], "sun"),
  feature("frost tufts", "🌨️", ["play"], "frost"),
  feature("a puff tail", "☁️", ["rest"], "cloud"),
  feature("a star marking", "⭐", ["explore"], "comet"),
];

export const WORD_LIST: readonly Word[] = [
  ...FEATURES,
  ...ACTIVITIES,
  ...THINGS,
  ...HERE,
  ...PLACES,
  ...COMPLIMENTS,
  ...TOPICS,
];
