import {defineConfig} from '@playwright/test';
export default defineConfig({
  testDir:'./tests',testMatch:'*.spec.ts',workers:1,timeout:process.env.REAL_TIMERS?360000:85000,
  expect:{timeout:process.env.REAL_TIMERS?40000:10000},
  use:{baseURL:`http://127.0.0.1:${process.env.TEST_PORT||3184}`,launchOptions:{executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']}},
  webServer:{command:'npm start',url:`http://127.0.0.1:${process.env.TEST_PORT||3184}/healthz`,env:{PORT:process.env.TEST_PORT||'3184',NODE_ENV:process.env.REAL_TIMERS?'production':'test',TEST_SPEED:'.26'},timeout:15000,reuseExistingServer:false},
});
