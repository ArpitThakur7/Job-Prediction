export type CityJob = { url: string; company: string; title: string; score: number };

export type CityCell = { job: CityJob | null; ix: number; iz: number; x: number; z: number; height: number };

export function jobDetailHref(url: string) {
  return `/jobs/detail?url=${encodeURIComponent(url)}`;
}

export const CELL = 1.45;
export const MAX_HEIGHT = 5;
const EMPTY_HEIGHT = 0.3;

/**
 * Places the top `size*size` jobs on a size×size grid. Cells nearest the back diagonal
 * (away from the camera) get the highest scores, so tall towers never hide short ones.
 */
export function cityLayout(jobs: CityJob[], size = 6): CityCell[] {
  const top = [...jobs]
    .filter((j) => Number.isFinite(j.score))
    .sort((a, b) => b.score - a.score)
    .slice(0, size * size);

  const cells: { ix: number; iz: number }[] = [];
  for (let ix = 0; ix < size; ix++) for (let iz = 0; iz < size; iz++) cells.push({ ix, iz });
  cells.sort((a, b) => a.ix + a.iz - (b.ix + b.iz) || Math.abs(a.ix - a.iz) - Math.abs(b.ix - b.iz));

  const offset = ((size - 1) * CELL) / 2;
  return cells.map(({ ix, iz }, i) => {
    const job = top[i] ?? null;
    const score = job ? Math.max(0, Math.min(100, job.score)) : 0;
    return {
      job,
      ix,
      iz,
      x: ix * CELL - offset,
      z: iz * CELL - offset,
      height: job ? Math.max(0.15, (score / 100) * MAX_HEIGHT) : EMPTY_HEIGHT,
    };
  });
}

/** Sample jobs for the clearly labelled example city shown before a user has real matches. */
export const DEMO_JOBS: CityJob[] = [
  ["Zomato", "Data Analyst", 87],
  ["Groww", "React Developer", 82],
  ["Freshworks", "Frontend Developer", 80],
  ["Meesho", "Data Engineer", 77],
  ["Razorpay", "Backend Intern", 74],
  ["CRED", "Product Analyst", 69],
  ["Ola", "Python Developer", 66],
  ["Swiggy", "ML Engineer", 61],
  ["Flipkart", "SDE 1", 58],
  ["Zepto", "Operations Analyst", 52],
  ["PhonePe", "QA Engineer", 45],
  ["Paytm", "Android Intern", 40],
].map(([company, title, score], i) => ({ url: `demo:${i}`, company: String(company), title: String(title), score: Number(score) }));
