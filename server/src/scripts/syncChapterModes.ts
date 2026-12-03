import 'dotenv/config';
import { setServers } from 'node:dns/promises';
import mongoose from 'mongoose';
import { StudyModel } from '../models/Study.js';
import { fetchAllChapterModesFromLichess } from '../utils/lichessImport.js';

setServers(['1.1.1.1', '8.8.8.8']);

const args = process.argv.slice(2);
const testStudyId = args.find((a) => !a.startsWith('--'));
const skipGames = args.includes('--skip-games');

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('Missing MONGODB_URI');

  await mongoose.connect(uri);
  console.log('Connected to MongoDB');

  const filter: Record<string, unknown> = testStudyId
    ? { studyId: testStudyId }
    : { chapterModesSyncedAt: null };

  if (!testStudyId && skipGames) {
    filter.category = { $ne: 'games' };
  }

  const studies = await StudyModel.find(filter)
    .select('studyId title category rawPgn chaptersCount')
    .lean();

  console.log(`Studies to process: ${studies.length}`);

  let updated = 0;
  let failed = 0;

  for (let i = 0; i < studies.length; i++) {
    const doc = studies[i];
    console.log(
      `[${i + 1}/${studies.length}] ${doc.studyId} (${doc.chaptersCount} ch) - ${doc.title}`
    );

    try {
      const { chapterModes, overallDefaultMode } = await fetchAllChapterModesFromLichess(
        doc.studyId,
        doc.rawPgn
      );

      await StudyModel.updateOne(
        { studyId: doc.studyId },
        {
          $set: {
            chapterModes,
            defaultMode: overallDefaultMode,
            chapterModesSyncedAt: new Date(),
          },
        }
      ).exec();

      updated += 1;
      const interactiveCount = Object.entries(chapterModes).filter(
        ([k, v]) => !/^\d+$/.test(k) && v === 'interactive'
      ).length;
      console.log(
        `  -> ok: defaultMode=${overallDefaultMode}, interactiveChapters=${interactiveCount}`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`  -> error: ${msg}`);
      failed += 1;
      if (msg === 'CLOUDFLARE_CHALLENGE') {
        console.error('Hit Cloudflare challenge. Stopping safely so you can resume later.');
        break;
      }
    }
  }

  console.log(`Finished. updated=${updated}, failed=${failed}`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});