import tseslint from 'typescript-eslint';

const outsideCore = 'core/ holds pure game rules: no Phaser, React, network or other src folders.';

export default tseslint.config(
  { ignores: ['dist', 'test-results', 'playwright-report', 'src/api'] },
  tseslint.configs.recommended,
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['phaser', 'phaser/*', 'react', 'react/*', 'react-dom', 'react-dom/*'], message: outsideCore },
            { regex: '(^|/)(ai|api|app|ui|world|assets|data)(\\.ts|/|$)', message: outsideCore },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        ...['window', 'document', 'fetch', 'localStorage'].map((name) => ({ name, message: outsideCore })),
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use a named stream from core/rng.ts.' },
      ],
    },
  },
);
