// Run: mongosh "<MONGO_URI>" --file queries/part3_aggregations.js

const spotify = db.getSiblingDB("spotify");

function show(title, cursor) {
  print(`\n=== ${title} ===`);
  cursor.forEach((document) => printjson(document));
}

// 1. Top 10 artists by average popularity, only artists with at least five tracks.
show(
  "1. Top 10 artists by average popularity",
  spotify.tracks.aggregate([
    { $unwind: "$artists" },
    { $group: { _id: "$artists", track_count: { $sum: 1 }, avg_popularity: { $avg: "$popularity" } } },
    { $match: { track_count: { $gte: 5 } } },
    { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
    { $limit: 10 },
    { $project: { _id: 0, artist: "$_id", avg_popularity: { $round: ["$avg_popularity", 1] } } },
  ]),
);

// 2. Four mood quadrants. A value >= 0.5 is considered high.
show(
  "2. Track distribution by mood",
  spotify.tracks.aggregate([
    {
      $set: {
        mood: {
          $switch: {
            branches: [
              {
                case: {
                  $and: [
                    { $gte: ["$audio_features.valence", 0.5] },
                    { $gte: ["$audio_features.energy", 0.5] },
                  ],
                },
                then: "happy",
              },
              {
                case: {
                  $and: [
                    { $lt: ["$audio_features.valence", 0.5] },
                    { $gte: ["$audio_features.energy", 0.5] },
                  ],
                },
                then: "angry",
              },
              {
                case: {
                  $and: [
                    { $gte: ["$audio_features.valence", 0.5] },
                    { $lt: ["$audio_features.energy", 0.5] },
                  ],
                },
                then: "calm",
              },
            ],
            default: "sad",
          },
        },
      },
    },
    { $group: { _id: "$mood", track_count: { $sum: 1 } } },
    { $project: { _id: 0, mood: "$_id", track_count: 1 } },
    { $sort: { mood: 1 } },
  ]),
);

// 3. The single most danceable genre among statistically useful samples.
show(
  "3. Most danceable genre",
  spotify.tracks.aggregate([
    {
      $group: {
        _id: "$track_genre",
        avg_danceability: { $avg: "$audio_features.danceability" },
        avg_energy: { $avg: "$audio_features.energy" },
        avg_valence: { $avg: "$audio_features.valence" },
        track_count: { $sum: 1 },
      },
    },
    { $match: { track_count: { $gte: 100 } } },
    { $sort: { avg_danceability: -1, _id: 1 } },
    { $limit: 1 },
    {
      $project: {
        _id: 0,
        genre: "$_id",
        avg_danceability: { $round: ["$avg_danceability", 3] },
        avg_energy: { $round: ["$avg_energy", 3] },
        avg_valence: { $round: ["$avg_valence", 3] },
        track_count: 1,
      },
    },
  ]),
);
