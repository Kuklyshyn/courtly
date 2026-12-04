import { createApp } from './app';
import { config } from './config';

createApp().listen(config.port, () => {
  console.log(`Courtly API listening on port ${config.port} (facility time zone ${config.facilityTimezone})`);
});
