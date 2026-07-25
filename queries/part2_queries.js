// Run after scripts/02_transform.js:
// mongosh "<MONGO_URI>" --file queries/part2_queries.js

const spotify = db.getSiblingDB("spotify");

function show(title, cursor) {
  print(`\n=== ${title} ===`);
  cursor.forEach((document) => printjson(document));
}

// 1. Party tracks: nested-field filtering, comparison operators and projection.
show(
  "1. Party tracks (first 20)",
  spotify.tracks
    .find(
      {
        "audio_features.danceability": { $gt: 0.7 },
        "audio_features.energy": { $gt: 0.7 },
        duration_ms: { $gte: 180_000, $lte: 300_000 },
      },
      {
        _id: 0,
        track_name: 1,
        artists: 1,
        duration_sec: 1,
        popularity: 1,
        "audio_features.danceability": 1,
        "audio_features.energy": 1,
      },
    )
    .sort({ popularity: -1 })
    .limit(20),
);

// 2. An artist must have >= 3 tracks and every one must have popularity >= 60.
show(
  "2. Artists whose every track is popular (top 20)",
  spotify.tracks.aggregate([
    { $unwind: "$artists" },
    {
      $group: {
        _id: "$artists",
        track_count: { $sum: 1 },
        min_popularity: { $min: "$popularity" },
        avg_popularity: { $avg: "$popularity" },
      },
    },
    { $match: { track_count: { $gte: 3 }, min_popularity: { $gte: 60 } } },
    { $sort: { avg_popularity: -1, track_count: -1, _id: 1 } },
    { $limit: 20 },
    {
      $project: {
        _id: 0,
        artist: "$_id",
        track_count: 1,
        min_popularity: { $round: ["$min_popularity", 1] },
        avg_popularity: { $round: ["$avg_popularity", 1] },
      },
    },
  ]),
);

// 3. Genre tempo outliers: calculate population standard deviation per genre,
// then keep tracks with tempo > average + two standard deviations.
show(
  "3. Tempo outliers by genre",
  spotify.tracks.aggregate([
    {
      $group: {
        _id: "$track_genre",
        avg_tempo_raw: { $avg: "$audio_features.tempo" },
        stddev_tempo: { $stdDevPop: "$audio_features.tempo" },
        tracks: {
          $push: {
            _id: "$_id",
            track_name: "$track_name",
            popularity: "$popularity",
            artists: "$artists",
            audio_features: { tempo: "$audio_features.tempo" },
          },
        },
      },
    },
    {
      $set: {
        outlier_threshold_raw: {
          $add: ["$avg_tempo_raw", { $multiply: [2, "$stddev_tempo"] }],
        },
      },
    },
    {
      $set: {
        outlier_tracks: {
          $filter: {
            input: "$tracks",
            as: "track",
            cond: { $gt: ["$$track.audio_features.tempo", "$outlier_threshold_raw"] },
          },
        },
      },
    },
    { $match: { "outlier_tracks.0": { $exists: true } } },
    {
      $project: {
        _id: 0,
        genre: "$_id",
        avg_tempo: { $round: ["$avg_tempo_raw", 1] },
        outlier_threshold: { $round: ["$outlier_threshold_raw", 1] },
        outlier_tracks: 1,
      },
    },
    { $sort: { genre: 1 } },
  ], { allowDiskUse: true }),
);

// 4. Quiet, speech-light, instrumental, non-explicit work tracks.
show(
  "4. Background work tracks (first 20)",
  spotify.tracks
    .find(
      {
        explicit: false,
        "audio_features.loudness": { $lt: -10 },
        "audio_features.speechiness": { $lt: 0.1 },
        "audio_features.instrumentalness": { $gt: 0.5 },
      },
      {
        _id: 0,
        track_name: 1,
        artists: 1,
        track_genre: 1,
        "audio_features.loudness": 1,
        "audio_features.speechiness": 1,
        "audio_features.instrumentalness": 1,
      },
    )
    .sort({ popularity: -1 })
    .limit(20),
);
