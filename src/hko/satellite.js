import { fetchImage } from '../lib/http.js';

export function getSatelliteImage() {
  return fetchImage('https://www.hko.gov.hk/content_elements_v2/images/satellite/front_S1.jpg');
}
