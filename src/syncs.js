import { syncPhotos } from './hko/photos.js';
import { syncStations } from './hko/stations.js';
import { syncInterchanges } from './kmb/interchanges.js';
import { syncCameras } from './td/cameras.js';

export const SYNCS = {
  weatherStations: syncStations,
  weatherPhotos: syncPhotos,
  trafficCameras: syncCameras,
  kmbInterchanges: syncInterchanges,
};
