/**
 * Genres for /radio genre. Each genre is a set of YouTube Music searches. The radio picks one at random,
 * takes songs from the results plus YouTube's "Mix" for one of them, and repeats. Add or edit freely:
 * ids must be unique and stable (they're what the slash command sends).
 */
export interface Genre {
  id: string;
  name: string;
  emoji: string;
  category: string;
  queries: string[];
}

/** Category order is the order shown in the /radio genre list. */
export const GENRES: Genre[] = [
  // Türkçe
  { id: "tr-pop", name: "Türkçe Pop", emoji: "🇹🇷", category: "Türkçe", queries: ["türkçe pop", "türkçe pop hit şarkılar", "en çok dinlenen türkçe pop", "yeni türkçe pop"] },
  { id: "tr-rap", name: "Türkçe Rap", emoji: "🎤", category: "Türkçe", queries: ["türkçe rap", "türkçe rap hitleri", "türkçe trap", "türkçe rap klasikleri"] },
  { id: "tr-rock", name: "Türkçe Rock", emoji: "🎸", category: "Türkçe", queries: ["türkçe rock", "türkçe rock klasikleri", "türkçe alternatif rock", "2000ler türkçe rock"] },
  { id: "tr-arabesk", name: "Arabesk", emoji: "🌙", category: "Türkçe", queries: ["arabesk", "arabesk klasikleri", "damar arabesk", "arabesk şarkılar"] },
  { id: "tr-halk", name: "Türk Halk Müziği", emoji: "🪕", category: "Türkçe", queries: ["türk halk müziği", "türküler", "en güzel türküler", "bağlama türkü"] },
  { id: "tr-anadolu-rock", name: "Anadolu Rock", emoji: "🌾", category: "Türkçe", queries: ["anadolu rock", "anatolian rock 70s", "barış manço cem karaca erkin koray", "anadolu psych rock"] },
  { id: "tr-90s", name: "90'lar Türkçe Pop", emoji: "📼", category: "Türkçe", queries: ["90lar türkçe pop", "90lar türkçe pop hitleri", "nostalji türkçe pop 90lar"] },
  { id: "tr-2000s", name: "2000'ler Türkçe Pop", emoji: "💿", category: "Türkçe", queries: ["2000ler türkçe pop", "2000ler türkçe pop hitleri", "2000'ler türkçe şarkılar"] },
  { id: "tr-sanat", name: "Türk Sanat Müziği", emoji: "🎻", category: "Türkçe", queries: ["türk sanat müziği", "türk sanat müziği şarkıları", "klasik türk müziği"] },
  { id: "tr-slow", name: "Türkçe Slow / Duygusal", emoji: "💔", category: "Türkçe", queries: ["türkçe slow şarkılar", "duygusal türkçe şarkılar", "türkçe aşk şarkıları"] },
  { id: "tr-indie", name: "Türkçe Indie / Alternatif", emoji: "🌿", category: "Türkçe", queries: ["türkçe indie", "türkçe alternatif", "türkçe indie pop"] },
  { id: "tr-party", name: "Türkçe Hareketli / Parti", emoji: "🎉", category: "Türkçe", queries: ["hareketli türkçe şarkılar", "türkçe parti şarkıları", "türkçe dans şarkıları"] },

  // Popular
  { id: "top-hits", name: "Top Hits", emoji: "🔥", category: "Popular", queries: ["top hits 2026", "most popular songs right now", "global top 50 songs", "viral hits"] },
  { id: "pop", name: "Pop", emoji: "🎶", category: "Popular", queries: ["pop hits", "best pop songs", "pop music"] },
  { id: "hip-hop", name: "Hip-Hop", emoji: "🎧", category: "Popular", queries: ["hip hop hits", "best hip hop songs", "rap hits"] },
  { id: "rnb", name: "R&B", emoji: "💜", category: "Popular", queries: ["r&b hits", "best r&b songs", "rnb soul hits"] },
  { id: "latin", name: "Latin / Reggaeton", emoji: "💃", category: "Popular", queries: ["reggaeton hits", "latin hits", "latin pop"] },
  { id: "kpop", name: "K-Pop", emoji: "🇰🇷", category: "Popular", queries: ["kpop hits", "best kpop songs", "kpop"] },
  { id: "afrobeats", name: "Afrobeats", emoji: "🌍", category: "Popular", queries: ["afrobeats hits", "afrobeats", "amapiano hits"] },
  { id: "dance-hits", name: "Dance Hits", emoji: "🕺", category: "Popular", queries: ["dance hits", "dance pop hits", "club hits"] },

  // Rap
  { id: "old-school-rap", name: "Old School Rap", emoji: "📻", category: "Rap", queries: ["old school hip hop 90s", "golden era hip hop", "90s rap classics", "80s hip hop classics"] },
  { id: "2000s-hip-hop", name: "2000s Hip-Hop", emoji: "💎", category: "Rap", queries: ["2000s hip hop hits", "2000s rap songs", "2000s hip hop classics"] },
  { id: "trap", name: "Trap", emoji: "🔊", category: "Rap", queries: ["trap hits", "trap music", "best trap songs"] },
  { id: "drill", name: "Drill", emoji: "🧊", category: "Rap", queries: ["drill music", "uk drill", "drill hits"] },
  { id: "phonk", name: "Phonk", emoji: "🚗", category: "Rap", queries: ["phonk", "drift phonk", "phonk hits"] },
  { id: "german-rap", name: "Deutschrap", emoji: "🇩🇪", category: "Rap", queries: ["deutschrap", "deutschrap hits", "deutsch rap"] },

  // Rock & metal
  { id: "rock", name: "Rock", emoji: "🎸", category: "Rock & Metal", queries: ["rock hits", "best rock songs", "rock music"] },
  { id: "classic-rock", name: "Classic Rock", emoji: "🦅", category: "Rock & Metal", queries: ["classic rock", "classic rock hits 70s 80s", "best classic rock songs"] },
  { id: "metal", name: "Metal", emoji: "🤘", category: "Rock & Metal", queries: ["metal", "heavy metal classics", "metal hits"] },
  { id: "indie", name: "Indie / Alternative", emoji: "🌀", category: "Rock & Metal", queries: ["indie rock", "alternative rock hits", "indie alternative"] },
  { id: "punk", name: "Punk & Pop-Punk", emoji: "🧷", category: "Rock & Metal", queries: ["pop punk hits", "punk rock", "pop punk 2000s"] },
  { id: "grunge", name: "Grunge", emoji: "🩶", category: "Rock & Metal", queries: ["grunge", "90s grunge", "grunge classics"] },
  { id: "emo", name: "Emo / 2000s Rock", emoji: "🖤", category: "Rock & Metal", queries: ["2000s emo songs", "2000s rock hits", "emo classics"] },

  // Chill
  { id: "lofi", name: "Lo-fi", emoji: "☕", category: "Chill", queries: ["lofi hip hop", "lofi beats", "chill lofi"] },
  { id: "jazz", name: "Jazz", emoji: "🎷", category: "Chill", queries: ["jazz classics", "smooth jazz saxophone", "jazz standards", "smooth jazz songs"] },
  { id: "classical", name: "Classical", emoji: "🎼", category: "Chill", queries: ["famous classical pieces", "classical piano pieces", "mozart beethoven chopin"] },
  { id: "ambient", name: "Ambient / Chill", emoji: "🌌", category: "Chill", queries: ["brian eno ambient", "ambient electronic", "chill electronic", "chillout"] },
  { id: "acoustic", name: "Acoustic", emoji: "🪵", category: "Chill", queries: ["acoustic songs", "acoustic covers", "acoustic chill"] },
  { id: "soul-funk", name: "Soul & Funk", emoji: "🕶️", category: "Chill", queries: ["soul classics", "funk classics", "70s soul funk"] },
  { id: "sleep", name: "Sleep / Relax", emoji: "😴", category: "Chill", queries: ["relaxing music", "peaceful piano", "calm relaxing songs", "relaxing piano songs"] },

  // Electronic
  { id: "edm", name: "EDM", emoji: "⚡", category: "Electronic", queries: ["edm hits", "edm festival", "best edm songs"] },
  { id: "house", name: "House", emoji: "🏠", category: "Electronic", queries: ["house music", "deep house", "tech house"] },
  { id: "techno", name: "Techno", emoji: "🔩", category: "Electronic", queries: ["techno", "melodic techno", "techno hits"] },
  { id: "dnb", name: "Drum & Bass", emoji: "🥁", category: "Electronic", queries: ["drum and bass", "liquid drum and bass songs", "drum and bass hits", "liquid dnb"] },
  { id: "synthwave", name: "Synthwave", emoji: "🌆", category: "Electronic", queries: ["synthwave", "retrowave", "outrun synthwave"] },

  // Decades
  { id: "70s", name: "70s", emoji: "🪩", category: "Decades", queries: ["70s hits", "best songs of the 70s", "70s disco hits"] },
  { id: "80s", name: "80s", emoji: "📼", category: "Decades", queries: ["80s hits", "best songs of the 80s", "80s pop"] },
  { id: "90s", name: "90s", emoji: "💾", category: "Decades", queries: ["90s hits", "best songs of the 90s", "90s pop"] },
  { id: "2000s-pop", name: "2000s Pop", emoji: "📱", category: "Decades", queries: ["2000s pop hits", "best songs of the 2000s", "2000s throwback hits"] },
  { id: "2010s", name: "2010s Hits", emoji: "🎆", category: "Decades", queries: ["2010s hits", "best songs of the 2010s", "2010s throwback"] },

  // Other
  { id: "reggae", name: "Reggae", emoji: "🟢", category: "Other", queries: ["reggae", "reggae classics", "bob marley reggae"] },
  { id: "country", name: "Country", emoji: "🤠", category: "Other", queries: ["country hits", "country music", "classic country"] },
  { id: "blues", name: "Blues", emoji: "🎺", category: "Other", queries: ["blues", "blues classics", "blues rock"] },
  { id: "soundtracks", name: "Gaming & Soundtracks", emoji: "🎮", category: "Other", queries: ["video game soundtrack", "movie soundtracks", "epic soundtrack music"] },
];

export const genresById = new Map(GENRES.map((g) => [g.id, g]));

export function genreLabel(genre: Genre): string {
  return `${genre.emoji} ${genre.name}`;
}

/** Genres matching what the user typed (name, category or id). Empty input returns everything in list order. */
export function searchGenres(input: string): Genre[] {
  const q = input.trim().toLocaleLowerCase("tr");
  if (!q) return GENRES;
  return GENRES.filter(
    (g) =>
      g.name.toLocaleLowerCase("tr").includes(q) ||
      g.category.toLocaleLowerCase("tr").includes(q) ||
      g.id.includes(q),
  );
}

/**
 * Resolves a genre from the slash command value. Unknown text becomes a custom "genre"
 * that searches for exactly what was typed (e.g. an artist name).
 */
export function resolveGenre(value: string): Genre {
  const byId = genresById.get(value);
  if (byId) return byId;
  const text = value.trim().slice(0, 80);
  const byName = GENRES.find((g) => g.name.toLocaleLowerCase("tr") === text.toLocaleLowerCase("tr"));
  if (byName) return byName;
  return { id: `custom:${text}`, name: text, emoji: "✨", category: "Custom", queries: [text] };
}
