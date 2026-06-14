require('dotenv').config({ path: '.env.local' });
const { runGraph } = require('./agent/graph');

async function test() {
  console.log("Starting test...");
  try {
    const res = await runGraph({
      query: 'hi',
      userId: 'test_user',
      mode: 'FINANCIAL_ADVISOR'
    });
    console.log("Result:", res);
  } catch (err) {
    console.error("Error:", err);
  }
}

test();
