import adapter from '@sveltejs/adapter-node';

/** @type {import('@sveltejs/kit').Config} */
const config = {
  kit: {
    paths: {
      base: process.env.SCRUPLE_BASE_PATH || '',
      relative: false
    },
    adapter: adapter({ out: 'build' })
  }
};

export default config;
