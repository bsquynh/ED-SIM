import { Config } from '@remotion/cli/config';
import path from 'node:path';

Config.setPublicDir(path.resolve(__dirname, '../public'));
Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.overrideWebpackConfig((currentConfig) => {
  return {
    ...currentConfig,
    resolve: {
      ...currentConfig.resolve,
      alias: {
        ...(currentConfig.resolve?.alias || {}),
        '@shared': path.resolve(__dirname, '../shared'),
      },
    },
  };
});
