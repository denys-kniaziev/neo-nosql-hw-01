// Run after importing and transforming the dataset:
// mongosh "<MONGO_URI>" --file queries/part4_indexes.js

const spotify = db.getSiblingDB("spotify");
const tracks = spotify.tracks;

function printExecutionSummary(label, explain) {
  const stats = explain.executionStats;
  print(`\n=== ${label} ===`);
  printjson({
    winningPlan: explain.queryPlanner.winningPlan,
    executionTimeMillis: stats.executionTimeMillis,
    totalKeysExamined: stats.totalKeysExamined,
    totalDocsExamined: stats.totalDocsExamined,
    nReturned: stats.nReturned,
  });
}

function dropIndexIfPresent(name) {
  if (tracks.getIndexes().some((index) => index.name === name)) {
    tracks.dropIndex(name);
  }
}

if (tracks.estimatedDocumentCount() === 0) {
  throw new Error("spotify.tracks is empty. Run 01_load_data.py and 02_transform.js first.");
}

const partyQuery = {
  track_genre: "pop",
  "audio_features.danceability": { $gte: 0.7 },
};
const partySort = { popularity: -1 };
const partyIndex = {
  track_genre: 1,
  "audio_features.danceability": 1,
  popularity: -1,
};

// Task 1: remove only indexes created by this homework so that the first plan
// is a genuine no-secondary-index baseline. The _id index is retained.
dropIndexIfPresent("genre_danceability_popularity");
printExecutionSummary(
  "Task 1: before index",
  tracks.find(partyQuery).sort(partySort).explain("executionStats"),
);
printjson(tracks.createIndex(partyIndex, { name: "genre_danceability_popularity" }));
printExecutionSummary(
  "Task 1: after index",
  tracks.find(partyQuery).sort(partySort).explain("executionStats"),
);

// Task 2: equality first, then the two range predicates used by the work-music query.
const workQuery = {
  explicit: false,
  "audio_features.instrumentalness": { $gt: 0.5 },
  "audio_features.speechiness": { $lt: 0.1 },
};
const workIndex = {
  explicit: 1,
  "audio_features.instrumentalness": 1,
  "audio_features.speechiness": 1,
};
dropIndexIfPresent("work_music_filters");
printExecutionSummary(
  "Task 2: before work-music index",
  tracks.find(workQuery).explain("executionStats"),
);
printjson(tracks.createIndex(workIndex, { name: "work_music_filters" }));
printExecutionSummary(
  "Task 2: after work-music index",
  tracks.find(workQuery).explain("executionStats"),
);

print("\nCurrent indexes:");
tracks.getIndexes().forEach((index) => printjson(index));
