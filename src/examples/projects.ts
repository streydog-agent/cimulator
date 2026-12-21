import { lessons } from './lessons'
import { examples } from './examples'

export type Files = Record<string, string>
export type Project = keyof typeof lessons | keyof typeof examples | 'Headers' | 'Statics'

const headers: Files = {
  'main.c': `#include "score.h"
#include <stdio.h>

int main(void) {
    add_points(BONUS);
    printf("Score: %d\\n", score);
    return score;
}
`,
  'score.h': `#ifndef SCORE_H
#define SCORE_H

#define BONUS 2
// Declarations share a name and a signature.
extern int score;
void add_points(int points);

#endif
`,
  'score.c': `#include "score.h"

// The definition allocates storage once.
int score = 40;

void add_points(int points) {
    score += points;
}
`,
}

const statics: Files = {
  'main.c': `#include "counter.h"
#include <stdio.h>

int total = 0;
static int count = 10;

static int next(void) {
    total++;
    return ++count;
}

int main(void) {
    int a = next();
    int b = tick();
    int c = tick();
    printf("%d %d %d (total %d)\\n", a, b, c, total);
    return total;
}
`,
  'counter.h': `extern int total;
int tick(void);
`,
  'counter.c': `#include "counter.h"
#include <stdio.h>

static int count = 20;

static int next(void) {
    total++;
    return ++count;
}

int tick(void) {
    static int calls;
    calls++;
    printf("Call %d\\n", calls);
    return next();
}
`,
}

export const projects = {
  ...Object.fromEntries(Object.entries({ ...examples, ...lessons }).map(([name, source]) => [name, { 'main.c': source }])),
  Headers: headers,
  Statics: statics,
} as Record<Project, Files>
