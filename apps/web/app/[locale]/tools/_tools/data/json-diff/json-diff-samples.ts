export const jsonDiffSampleBefore = `{
  "name": "Ada",
  "age": 36,
  "skills": ["math", "poetry"],
  "address": { "city": "London", "zip": "W1" },
  "active": true
}`;

export const jsonDiffSampleAfter = `{
  "active": true,
  "name": "Ada Lovelace",
  "age": 36.0,
  "skills": ["math", "engines", "poetry"],
  "address": { "city": "London" },
  "email": "ada@example.com"
}`;
