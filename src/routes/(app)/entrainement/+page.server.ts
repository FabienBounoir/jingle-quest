import type { PageServerLoad } from './$types';
import { practiceQuestions } from '$lib/server/play';

export const load: PageServerLoad = async () => ({ questions: await practiceQuestions() });
