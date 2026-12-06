import data from './defaultPresets.json';
import { CriterionRef } from './interfaces';

export const API_BASE = import.meta.env.MODE === 'development' ? 'http://localhost:80' : '';

export const top_left_image = 'https://www.the-sun.com/wp-content/uploads/sites/6/2022/01/NINTCHDBPICT000283898937.jpg';

export const defaultPresets = data as { [name: string]: CriterionRef[] };

// dev = development
// build = production
