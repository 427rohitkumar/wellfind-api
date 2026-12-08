export interface StudyQuestion {
  type: 'mcq' | 'short' | 'long'
  text: string
  options?: string[]
  answer?: string
  hint?: string
}

const code = (text: string, hint: string, answer: string): StudyQuestion => ({
  type: 'long',
  text,
  hint,
  answer,
})

export const C_MODULE_QUESTIONS: Record<number, StudyQuestion[]> = {
  1: [
    code(
      'Write a C program to print your full name, city, and learning goal on three separate lines using a single printf() call.',
      'Use \\n inside one printf("...") string.',
      '#include <stdio.h>\\nint main() { printf("Name: Aarav\\nCity: Patna\\nGoal: Systems Programming\\n"); return 0; }',
    ),
    code(
      'Write a C program that prints a 5-line ASCII box border around the text "WELLFIND C" using printf().',
      'Print top border, middle text line with |, and bottom border.',
      'printf("+------------+\\n| WELLFIND C |\\n+------------+\\n");',
    ),
    code(
      'Write a C program that prints a right-angled triangle of stars (*) with 4 rows using printf() statements.',
      'Print *, **, ***, **** on consecutive lines.',
      'printf("*\\n**\\n***\\n****\\n");',
    ),
    code(
      'Write a C program that prints the exact output: C Language (1972) - "Dennis Ritchie" (include the double quotes in the output).',
      'Escape double quotes with \\".',
      'printf("C Language (1972) - \\"Dennis Ritchie\\"\\n");',
    ),
    code(
      'Write a C program that prints a neat 3-column table header and 2 rows (Topic | Use | Example) aligned with \\t (tabs).',
      'Use \\t between columns and \\n at the end of each row.',
      'printf("Topic\\tUse\\tExample\\nOS\\tKernel\\tLinux\\nIoT\\tFirmware\\tRouter\\n");',
    ),
    code(
      'Write a C program that demonstrates what happens when you return 0 vs return 1 from main(), and explain how the OS reads exit codes.',
      'Exit code 0 means success; non-zero signals an error to the shell/OS.',
      'int main() { printf("Program succeeded\\n"); return 0; }',
    ),
    code(
      'Write a C program that prints a C file path containing backslashes: C:\\wellfind\\c_course\\main.c',
      'Escape each backslash as \\\\.',
      'printf("C:\\\\wellfind\\\\c_course\\\\main.c\\n");',
    ),
    code(
      'Write a C program that calculates and prints the result of (25 + 15) * 2 directly inside printf() without declaring variables.',
      'Pass (25 + 15) * 2 as the second argument to printf("%d\\n", ...).',
      'printf("Result = %d\\n", (25 + 15) * 2);',
    ),
    code(
      'Write a C program that prints a formatted invoice slip for 2 items with prices and total using printf() alignment.',
      'Use \\t or width specifiers like %-15s and %5d.',
      'printf("%-15s %5d\\n%-15s %5d\\n%-15s %5d\\n", "C Book", 299, "Lab Guide", 199, "Total", 498);',
    ),
    code(
      'Write a C program that prints a 3-step compilation pipeline diagram (Source.c -> Compiler -> Executable) cleanly on the console.',
      'Use printf() with arrows -> and newline characters.',
      'printf("[main.c] --> [GCC Compiler] --> [a.out / main.exe]\\n");',
    ),
  ],
  2: [
    code(
      'Write a C program to convert a decimal integer (0 to 15, e.g., 13) into its 4-bit binary representation and print each bit.',
      'Extract bits using (n >> 3) & 1 down to (n >> 0) & 1.',
      'int n = 13; printf("%d%d%d%d\\n", (n>>3)&1, (n>>2)&1, (n>>1)&1, n&1);',
    ),
    code(
      'Write a C program that takes two 1-byte integers (e.g., 5 and 3), adds them, and prints both their decimal sum and their bitwise AND/OR results.',
      'Use +, &, and | operators and print with %d.',
      'int a = 5, b = 3; printf("Sum=%d AND=%d OR=%d\\n", a+b, a&b, a|b);',
    ),
    code(
      'Write a C program that prints the ASCII integer code (which the machine stores in binary) for each character in "CODE".',
      'Print char with %c and its numeric ASCII code with %d.',
      'printf("C=%d O=%d D=%d E=%d\\n", \'C\', \'O\', \'D\', \'E\');',
    ),
    code(
      'Write a C program that simulates a simple 2-bit binary adder: given two bits a = 1 and b = 1, compute and print Sum (a ^ b) and Carry (a & b).',
      'XOR gives Sum bit, AND gives Carry bit.',
      'int a = 1, b = 1; printf("Sum=%d Carry=%d\\n", a ^ b, a & b);',
    ),
    code(
      'Write a C program that reads an integer N and prints its 8-bit binary form using a loop and bitwise shift.',
      'Loop i from 7 down to 0 and print (N >> i) & 1.',
      'for (int i = 7; i >= 0; i--) printf("%d", (n >> i) & 1);',
    ),
    code(
      'Write a C program that demonstrates the difference between compiled integer division (7 / 2) and floating-point division (7.0 / 2.0).',
      'Print both %d for 7/2 and %.2f for 7.0/2.0.',
      'printf("Int: %d | Float: %.2f\\n", 7 / 2, 7.0 / 2.0);',
    ),
    code(
      'Write a C program that counts how many 1-bits (ON switches) are set in the binary representation of an integer n = 29.',
      'Check (n & 1) in a while loop and right-shift n >>= 1.',
      'int n = 29, c = 0; while (n) { c += n & 1; n >>= 1; } printf("1-bits = %d\\n", c);',
    ),
    code(
      'Write a C program that swaps two numbers using bitwise XOR (a ^= b; b ^= a; a ^= b;) without using a third variable.',
      'Apply XOR three times between a and b.',
      'int a = 12, b = 7; a ^= b; b ^= a; a ^= b; printf("%d %d\\n", a, b);',
    ),
    code(
      'Write a C program that checks whether a given integer n is even or odd using the bitwise operator (n & 1) instead of %.',
      'If (n & 1) == 0, the number is even; otherwise odd.',
      'int n = 14; printf("%s\\n", (n & 1) ? "Odd" : "Even");',
    ),
    code(
      'Write a C program that checks if a number n is an exact power of 2 using binary logic (n > 0 && (n & (n - 1)) == 0).',
      'Powers of 2 have only one 1-bit in binary.',
      'int n = 16; printf("%s\\n", (n > 0 && (n & (n - 1)) == 0) ? "Power of 2" : "Not");',
    ),
  ],
  3: [
    code(
      'Fix and write a valid C program from this broken snippet: #include<stdio.h> INT main() { printf("Start") printf("End") Return 0 }',
      'Fix lowercase int/return, add semicolons ;, and add \\n.',
      '#include <stdio.h>\\nint main() { printf("Start\\n"); printf("End\\n"); return 0; }',
    ),
    code(
      'Write a C program that defines two separate helper functions add(a, b) and sub(a, b) in their own { } blocks and calls both from main().',
      'Define int add(int a, int b) and int sub(int a, int b) above main().',
      'int add(int a, int b) { return a + b; } int sub(int a, int b) { return a - b; } int main() { printf("%d %d\\n", add(8,3), sub(8,3)); return 0; }',
    ),
    code(
      'Write a C program that demonstrates block shadowing: declare int x = 10 in main(), create an inner { int x = 99; ... } block, and print x inside and after the block.',
      'Inner { } creates a nested block scope.',
      'int main() { int x = 10; { int x = 99; printf("Inner: %d\\n", x); } printf("Outer: %d\\n", x); return 0; }',
    ),
    code(
      'Write a C program that uses comments (both // and /* ... */) to document an area-of-circle calculation.',
      'Add a multi-line header comment and inline // comments.',
      '/* Area of Circle */\\nint main() { double r = 5.0; // radius\\n printf("%.2f\\n", 3.14159 * r * r); return 0; }',
    ),
    code(
      'Write a C program that prints a formatted 4-row student mark-sheet using printf() width specifiers (%-12s, %4d).',
      'Use left-aligned strings %-12s and right-aligned numbers %4d.',
      'printf("%-12s %4s\\n%-12s %4d\\n%-12s %4d\\n", "Subject", "Marks", "Math", 94, "C Prog", 98);',
    ),
    code(
      'Write a C program that intentionally tests statement execution order by updating a counter variable step-by-step and printing after each statement.',
      'Execute 4 sequential statements modifying x.',
      'int x = 1; x = x + 4; printf("%d ", x); x = x * 3; printf("%d\\n", x);',
    ),
    code(
      'Write a C program that uses \\r (carriage return) or \\t (tab) and \\n (newline) to format a progress line and summary.',
      'Use \\t for columns and \\n for new lines.',
      'printf("Step 1:\\tCompile\\nStep 2:\\tLink\\nStep 3:\\tExecute\\n");',
    ),
    code(
      'Write a C program that takes no input and prints the exact return value of printf("Hello") (hint: printf returns the number of characters printed!).',
      'Store int count = printf("Hello"); and print count.',
      'int c = printf("Hello"); printf("\\nChars printed = %d\\n", c);',
    ),
    code(
      'Write a C program that separates input/output logic into a printBanner() block and calculation logic into a computeTotal() block.',
      'Write void printBanner() and int computeTotal(int qty, int price).',
      'void printBanner() { printf("=== BILL ===\\n"); } int computeTotal(int q, int p) { return q * p; }',
    ),
    code(
      'Write a C program that prints a 3x3 grid of numbers 1 to 9 using clean formatted printf() statements.',
      'Use %2d spacing for neat grid alignment.',
      'printf("%2d %2d %2d\\n%2d %2d %2d\\n%2d %2d %2d\\n", 1,2,3,4,5,6,7,8,9);',
    ),
  ],
  4: [
    code(
      'Write a C program to swap the values of two integer variables a and b using a temporary variable, and print before/after values.',
      'Use int temp = a; a = b; b = temp;',
      'int a = 10, b = 25, temp = a; a = b; b = temp; printf("a=%d b=%d\\n", a, b);',
    ),
    code(
      'Write a C program to swap two integer variables a and b WITHOUT using a third temporary variable (using + and -).',
      'a = a + b; b = a - b; a = a - b;',
      'int a = 10, b = 25; a = a + b; b = a - b; a = a - b; printf("a=%d b=%d\\n", a, b);',
    ),
    code(
      'Write a C program that converts temperature from Celsius (float c = 37.5) to Fahrenheit using F = (C * 9 / 5) + 32 and prints up to 2 decimal places.',
      'Use 9.0 / 5.0 to avoid integer division truncation, and print with %.2f.',
      'float c = 37.5, f = (c * 9.0f / 5.0f) + 32.0f; printf("F = %.2f\\n", f);',
    ),
    code(
      'Write a C program that calculates Simple Interest SI = (P * R * T) / 100 using double variables and prints the result with 2 decimal places.',
      'Declare double p, r, t, si; and use %.2lf.',
      'double p = 10000, r = 7.5, t = 3; double si = (p * r * t) / 100.0; printf("SI = %.2lf\\n", si);',
    ),
    code(
      'Write a C program that demonstrates char-to-ASCII conversion: convert lowercase \'g\' to uppercase \'G\' using ASCII math (ch - 32).',
      'Subtract 32 (or \'a\' - \'A\') from lowercase char.',
      'char ch = \'g\'; char upper = ch - (\'a\' - \'A\'); printf("%c -> %c\\n", ch, upper);',
    ),
    code(
      'Write a C program that prints the exact memory size (in bytes) of char, short, int, long, float, and double using sizeof and %zu.',
      'Call sizeof(type) for each data type.',
      'printf("char=%zu short=%zu int=%zu long=%zu float=%zu double=%zu\\n", sizeof(char), sizeof(short), sizeof(int), sizeof(long), sizeof(float), sizeof(double));',
    ),
    code(
      'Write a C program that demonstrates float vs double precision by storing 1.0 / 3.0 in both and printing 15 decimal digits (%.15f vs %.15lf).',
      'Notice how float loses accuracy after ~7 digits while double stays accurate to ~15.',
      'float f = 1.0f / 3.0f; double d = 1.0 / 3.0; printf("float:  %.15f\\ndouble: %.15lf\\n", f, d);',
    ),
    code(
      'Write a C program that splits a total number of seconds (e.g., 3665) into hours, minutes, and remaining seconds using / and %.',
      'hours = sec / 3600; mins = (sec % 3600) / 60; rem = sec % 60;',
      'int s = 3665; printf("%dh %dm %ds\\n", s/3600, (s%3600)/60, s%60);',
    ),
    code(
      'Write a C program that demonstrates integer overflow: assign 2147483647 (INT_MAX from <limits.h>) to a signed int, add 1, and print the result.',
      'Include <limits.h> and print INT_MAX and INT_MAX + 1.',
      '#include <limits.h>\\nint x = INT_MAX; printf("Max=%d, Max+1=%d\\n", x, x + 1);',
    ),
    code(
      'Write a C program that computes the average of 3 integer marks (e.g., 85, 90, 92) using explicit type casting (float)sum / 3 so the decimal part is not lost.',
      'Cast sum to (float) before dividing by 3.',
      'int a = 85, b = 90, c = 92; float avg = (float)(a + b + c) / 3; printf("Avg = %.2f\\n", avg);',
    ),
  ],
  5: [
    code(
      'Write a C program that uses const float PI = 3.14159; to compute both the area and circumference of a circle with radius 7.5.',
      'Area = PI * r * r; Circumference = 2 * PI * r.',
      'const float PI = 3.14159f; float r = 7.5f; printf("Area=%.2f Circ=%.2f\\n", PI*r*r, 2*PI*r);',
    ),
    code(
      'Write a C program that extracts and prints the last digit and first digit of a 4-digit integer (e.g., 4829) using % and /.',
      'last = n % 10; first = n / 1000;',
      'int n = 4829; printf("First=%d Last=%d\\n", n / 1000, n % 10);',
    ),
    code(
      'Write a C program that demonstrates pre-increment (++a) vs post-increment (a++) in expressions and prints the intermediate values.',
      'y = ++a increments first; z = b++ assigns first then increments.',
      'int a = 5, b = 5; int y = ++a; int z = b++; printf("y=%d a=%d | z=%d b=%d\\n", y, a, z, b);',
    ),
    code(
      'Write a C program using <stdbool.h> that checks whether a year (e.g., 2024) is a leap year using a single boolean expression with && and ||.',
      '(year % 4 == 0 && year % 100 != 0) || (year % 400 == 0)',
      'int y = 2024; bool leap = (y % 4 == 0 && y % 100 != 0) || (y % 400 == 0); printf("Leap=%d\\n", leap);',
    ),
    code(
      'Write a C program that evaluates and prints the difference between 10 + 20 * 3 / 5 - 2 and ((10 + 20) * 3) / (5 - 2) to prove operator precedence.',
      'Use printf() for both expressions.',
      'printf("Expr1=%d Expr2=%d\\n", 10 + 20 * 3 / 5 - 2, ((10 + 20) * 3) / (5 - 2));',
    ),
    code(
      'Write a C program using compound assignment operators (+=, -=, *=, /=, %=) to track a bank balance across 4 transactions.',
      'Start with balance = 5000 and apply +=, -=, *=, /=.',
      'int bal = 5000; bal += 1500; bal -= 800; bal *= 2; bal %= 1000; printf("Bal=%d\\n", bal);',
    ),
    code(
      'Write a C program that checks if a character ch = \'M\' is an uppercase letter without using <ctype.h>, using relational & logical operators.',
      'Check (ch >= \'A\' && ch <= \'Z\').',
      'char ch = \'M\'; bool isUpper = (ch >= \'A\' && ch <= \'Z\'); printf("%d\\n", isUpper);',
    ),
    code(
      'Write a C program that reverses a 3-digit number (e.g., 374 -> 473) purely using arithmetic operators (/ and %).',
      'd1 = n % 10; d2 = (n / 10) % 10; d3 = n / 100; rev = d1*100 + d2*10 + d3;',
      'int n = 374; int rev = (n%10)*100 + ((n/10)%10)*10 + (n/100); printf("%d\\n", rev);',
    ),
    code(
      'Write a C program that checks if 3 given side lengths (a = 3, b = 4, c = 5) form a valid triangle using logical &&.',
      'A triangle is valid if (a+b>c) && (a+c>b) && (b+c>a).',
      'int a=3, b=4, c=5; bool valid = (a+b>c) && (a+c>b) && (b+c>a); printf("Valid=%d\\n", valid);',
    ),
    code(
      'Write a C program that demonstrates short-circuit evaluation with && and || using an int x = 0; (x != 0 && 10 / x > 1).',
      'Because x != 0 is false, 10 / x is never evaluated (preventing divide-by-zero).',
      'int x = 0; bool safe = (x != 0 && (10 / x) > 1); printf("Safe=%d\\n", safe);',
    ),
  ],
  6: [
    code(
      'Write a C program that reads an integer and prints whether it is Positive, Negative, or Zero using if...else if...else.',
      'Check n > 0, else if n < 0, else Zero.',
      'if (n > 0) printf("Positive"); else if (n < 0) printf("Negative"); else printf("Zero");',
    ),
    code(
      'Write a C program to find the largest among three integers a, b, and c using nested if...else statements.',
      'Compare a >= b first, then compare winner against c.',
      'if (a >= b) { if (a >= c) max = a; else max = c; } else { if (b >= c) max = b; else max = c; }',
    ),
    code(
      'Write a C program that computes an electricity bill based on units: first 100 units @ Rs 5/unit, next 100 units @ Rs 7/unit, above 200 @ Rs 10/unit.',
      'Use an else if ladder for slab calculation.',
      'if (u <= 100) bill = u * 5; else if (u <= 200) bill = 500 + (u - 100) * 7; else bill = 1200 + (u - 200) * 10;',
    ),
    code(
      'Write a C program using the ternary operator (? :) to find the minimum of two numbers a and b and assign it to minVal.',
      'int minVal = (a < b) ? a : b;',
      'int a = 14, b = 9; int minVal = (a < b) ? a : b; printf("Min = %d\\n", minVal);',
    ),
    code(
      'Write a C program using switch that acts as a basic calculator (+, -, *, /) for two numbers.',
      'Switch on char op and handle divide-by-zero inside case \'/\'.',
      'switch (op) { case \'+\': printf("%.2f", a+b); break; case \'-\': printf("%.2f", a-b); break; case \'*\': printf("%.2f", a*b); break; case \'/\': if(b!=0) printf("%.2f", a/b); break; }',
    ),
    code(
      'Write a C program using switch to check whether a given lowercase character is a Vowel or a Consonant (group vowel cases together without break).',
      'Stack case \'a\': case \'e\': case \'i\': case \'o\': case \'u\': printf("Vowel"); break;',
      'switch (ch) { case \'a\': case \'e\': case \'i\': case \'o\': case \'u\': printf("Vowel"); break; default: printf("Consonant"); }',
    ),
    code(
      'Write a C program using nested if to check loan eligibility: age >= 21, monthlyIncome >= 25000, and creditScore >= 700, printing the exact rejection reason if any fails.',
      'Check each condition in nested levels with specific else messages.',
      'if (age >= 21) { if (inc >= 25000) { if (score >= 700) printf("Approved"); else printf("Low score"); } else printf("Low income"); } else printf("Underage");',
    ),
    code(
      'Write a C program using a while loop to reverse a given integer (e.g., 12345 -> 54321) and print the reversed number.',
      'While n > 0: rev = rev * 10 + (n % 10); n /= 10;',
      'int n = 12345, rev = 0; while (n > 0) { rev = rev * 10 + n % 10; n /= 10; } printf("%d\\n", rev);',
    ),
    code(
      'Write a C program using a while loop to check if a number is a Palindrome (reads the same forward and backward, e.g., 1221).',
      'Save original = n, reverse into rev, then compare original == rev.',
      'int orig = n, rev = 0; while (n > 0) { rev = rev * 10 + n % 10; n /= 10; } printf("%s\\n", orig == rev ? "Palindrome" : "Not");',
    ),
    code(
      'Write a C program using a while loop to count how many digits are in a positive integer (e.g., 98765 -> 5 digits).',
      'Divide n by 10 in a while (n > 0) loop and increment count.',
      'int n = 98765, count = 0; while (n > 0) { count++; n /= 10; } printf("Digits = %d\\n", count);',
    ),
  ],
  7: [
    code(
      'Write a C program using scanf() and a for loop to print the multiplication table of any user-entered number N up to 10.',
      'Read N with scanf("%d", &n) and loop i from 1 to 10.',
      'scanf("%d", &n); for (int i = 1; i <= 10; i++) printf("%d x %d = %d\\n", n, i, n * i);',
    ),
    code(
      'Write a C program using a do/while loop to build a simple menu that keeps asking the user for a number until they enter 0 to exit.',
      'Use do { scanf("%d", &choice); ... } while (choice != 0);',
      'int ch; do { printf("Enter number (0 to quit): "); scanf("%d", &ch); } while (ch != 0);',
    ),
    code(
      'Write a C program to calculate the factorial of a user-entered number N using a for loop.',
      'Multiply long long fact = 1 by i from 1 to N.',
      'long long fact = 1; for (int i = 1; i <= n; i++) fact *= i; printf("%lld\\n", fact);',
    ),
    code(
      'Write a C program to print the first N terms of the Fibonacci series (0, 1, 1, 2, 3, 5, 8...) using a for loop.',
      'Track a = 0, b = 1; next = a + b; a = b; b = next;',
      'int a = 0, b = 1, next; for (int i = 1; i <= n; i++) { printf("%d ", a); next = a + b; a = b; b = next; }',
    ),
    code(
      'Write a C program to check whether a user-entered integer N is a Prime Number or Not using a for loop and break.',
      'Check divisors from i = 2 up to i * i <= n; if n % i == 0, set isPrime = 0 and break.',
      'int isPrime = (n > 1); for (int i = 2; i * i <= n; i++) { if (n % i == 0) { isPrime = 0; break; } }',
    ),
    code(
      'Write a C program using nested for loops to print a right-aligned pyramid of stars (*) with 5 rows.',
      'Print (5 - row) spaces, then (2 * row - 1) stars.',
      'for (int r = 1; r <= 5; r++) { for (int s = 1; s <= 5 - r; s++) printf(" "); for (int k = 1; k <= 2 * r - 1; k++) printf("*"); printf("\\n"); }',
    ),
    code(
      'Write a C program using nested for loops to print Floyd\'s Triangle (1 / 2 3 / 4 5 6 / 7 8 9 10) for 4 rows.',
      'Keep a running counter num = 1 and increment on each inner print.',
      'int num = 1; for (int i = 1; i <= 4; i++) { for (int j = 1; j <= i; j++) printf("%d ", num++); printf("\\n"); }',
    ),
    code(
      'Write a C program that reads 10 integers from the user, skips negative numbers using continue, and prints the sum of only positive numbers.',
      'If (x < 0) continue; otherwise sum += x;',
      'int sum = 0, x; for (int i = 0; i < 10; i++) { scanf("%d", &x); if (x < 0) continue; sum += x; }',
    ),
    code(
      'Write a C program to check if a 3-digit number is an Armstrong number (sum of cubes of digits equals the number, e.g., 153 = 1^3 + 5^3 + 3^3).',
      'Extract each digit with % 10, add d*d*d to sum, and divide by 10.',
      'int orig = n, sum = 0; while (n > 0) { int d = n % 10; sum += d*d*d; n /= 10; } printf("%s\\n", sum == orig ? "Armstrong" : "No");',
    ),
    code(
      'Write a C program to find the GCD (Greatest Common Divisor) of two user-entered integers using a while loop (Euclidean algorithm).',
      'While b != 0: temp = b; b = a % b; a = temp;',
      'while (b != 0) { int t = b; b = a % b; a = t; } printf("GCD = %d\\n", a);',
    ),
  ],
  8: [
    code(
      'Write a C program that reads 5 integers into an array and prints the maximum and minimum values.',
      'Initialize max = arr[0] and min = arr[0], then compare in a loop.',
      'int max = arr[0], min = arr[0]; for (int i = 1; i < 5; i++) { if (arr[i] > max) max = arr[i]; if (arr[i] < min) min = arr[i]; }',
    ),
    code(
      'Write a C program to reverse an array in-place (without creating a second array) using two index pointers (left and right).',
      'Swap arr[left] and arr[right] while left < right.',
      'for (int l = 0, r = n - 1; l < r; l++, r--) { int t = arr[l]; arr[l] = arr[r]; arr[r] = t; }',
    ),
    code(
      'Write a C program to perform Linear Search: find whether a target key exists in an array and print its index (or -1 if not found).',
      'Loop i from 0 to n - 1; if arr[i] == key, print i and break.',
      'int idx = -1; for (int i = 0; i < n; i++) { if (arr[i] == key) { idx = i; break; } }',
    ),
    code(
      'Write a C program to find the Second Largest element in an integer array in a single pass.',
      'Track firstMax and secondMax.',
      'int m1 = INT_MIN, m2 = INT_MIN; for (int i=0;i<n;i++){ if(a[i]>m1){m2=m1;m1=a[i];} else if(a[i]>m2 && a[i]<m1){m2=a[i];} }',
    ),
    code(
      'Write a C program to sort an integer array in ascending order using Bubble Sort.',
      'Use nested loops comparing arr[j] > arr[j + 1] and swapping.',
      'for (int i=0;i<n-1;i++) for (int j=0;j<n-1-i;j++) if (a[j]>a[j+1]) { int t=a[j]; a[j]=a[j+1]; a[j+1]=t; }',
    ),
    code(
      'Write a C program to count how many times each element appears (or count occurrences of a target X) in an array.',
      'Increment count whenever arr[i] == target.',
      'int count = 0; for (int i = 0; i < n; i++) if (arr[i] == target) count++;',
    ),
    code(
      'Write a C program that prints the memory address of every element in int arr[4] using &arr[i] and verifies each address increases by sizeof(int) bytes.',
      'Print (void*)&arr[i] with %p.',
      'for (int i = 0; i < 4; i++) printf("arr[%d] @ %p\\n", i, (void*)&arr[i]);',
    ),
    code(
      'Write a C program to add two 2x3 matrices and store the result in a third 2x3 matrix.',
      'c[i][j] = a[i][j] + b[i][j] inside nested loops.',
      'for (int i=0;i<2;i++) for (int j=0;j<3;j++) c[i][j] = a[i][j] + b[i][j];',
    ),
    code(
      'Write a C program to compute and print the Transpose of a 2x3 matrix (resulting in a 3x2 matrix).',
      'transpose[j][i] = matrix[i][j].',
      'for (int i=0;i<2;i++) for (int j=0;j<3;j++) t[j][i] = m[i][j];',
    ),
    code(
      'Write a C program to calculate the sum of the main diagonal elements of a 3x3 square matrix.',
      'Sum elements where row == col (matrix[i][i]).',
      'int diag = 0; for (int i = 0; i < 3; i++) diag += m[i][i]; printf("Diagonal = %d\\n", diag);',
    ),
  ],
  9: [
    code(
      'Write a C program to find the length of a string WITHOUT using strlen() (loop until the null terminator \'\\0\').',
      'Increment len while str[len] != \'\\0\'.',
      'int len = 0; while (str[len] != \'\\0\') len++; printf("Length = %d\\n", len);',
    ),
    code(
      'Write a C program to reverse a string in-place without using strrev().',
      'Swap str[l] and str[r] from 0 and len - 1 inward.',
      'for (int l = 0, r = strlen(s) - 1; l < r; l++, r--) { char t = s[l]; s[l] = s[r]; s[r] = t; }',
    ),
    code(
      'Write a C program to check whether a given string (e.g., "madam") is a Palindrome without using strrev().',
      'Compare s[l] != s[r] moving inward; if mismatch, not palindrome.',
      'int ok = 1; for (int l = 0, r = strlen(s)-1; l < r; l++, r--) if (s[l] != s[r]) { ok = 0; break; }',
    ),
    code(
      'Write a C program to count the number of vowels, consonants, digits, and spaces in a given string.',
      'Loop through each char until \'\\0\' and classify using if-else.',
      'for (int i = 0; s[i] != \'\\0\'; i++) { /* check vowels, digits, spaces, else consonant */ }',
    ),
    code(
      'Write a C program to copy one string into another WITHOUT using strcpy().',
      'Copy s[i] into dest[i] in a loop and append \'\\0\' at the end.',
      'int i = 0; while (src[i] != \'\\0\') { dst[i] = src[i]; i++; } dst[i] = \'\\0\';',
    ),
    code(
      'Write a C program to convert all lowercase letters in a string to uppercase without using strupr().',
      'If s[i] >= \'a\' && s[i] <= \'z\', subtract 32.',
      'for (int i = 0; s[i] != \'\\0\'; i++) if (s[i] >= \'a\' && s[i] <= \'z\') s[i] -= 32;',
    ),
    code(
      'Write a C program that compares two strings lexicographically WITHOUT using strcmp() and returns 0 if equal.',
      'Loop while s1[i] && s1[i] == s2[i]; return s1[i] - s2[i].',
      'int i = 0; while (s1[i] && s1[i] == s2[i]) i++; int cmp = (unsigned char)s1[i] - (unsigned char)s2[i];',
    ),
    code(
      'Write a C program to concatenate two strings WITHOUT using strcat().',
      'Find end of str1 (where \'\\0\'), then copy str2 starting from there.',
      'int i = strlen(s1), j = 0; while (s2[j] != \'\\0\') s1[i++] = s2[j++]; s1[i] = \'\\0\';',
    ),
    code(
      'Write a C program to count the total number of words in a sentence string (separated by spaces).',
      'Count transitions from space to non-space character.',
      'int words = 0, inWord = 0; for (int i=0; s[i]; i++) { if (s[i]==\' \') inWord=0; else if (!inWord) { inWord=1; words++; } }',
    ),
    code(
      'Write a C program that prints each character of a string along with its exact RAM memory address using %c and %p.',
      'Print s[i] and (void*)&s[i].',
      'for (int i = 0; s[i] != \'\\0\'; i++) printf("%c @ %p\\n", s[i], (void*)&s[i]);',
    ),
  ],
  10: [
    code(
      'Write a C program that declares an int x = 50, creates a pointer p = &x, modifies x to 100 through *p, and prints both x and *p.',
      'Assign *p = 100;',
      'int x = 50; int* p = &x; *p = 100; printf("x=%d *p=%d\\n", x, *p);',
    ),
    code(
      'Write a C program to compute the sum of all elements in an integer array using ONLY pointer traversal (*p and p++) — no array [] indexing.',
      'Point int* p = arr; and loop n times adding *p and incrementing p++.',
      'int arr[] = {4, 8, 12, 16}, sum = 0; int* p = arr; for (int i=0; i<4; i++, p++) sum += *p;',
    ),
    code(
      'Write a C program to reverse an array using two pointers (int* left = arr; int* right = arr + n - 1;) instead of integer indexes.',
      'While left < right: swap *left and *right, then left++, right--.',
      'int *l = arr, *r = arr + n - 1; while (l < r) { int t = *l; *l = *r; *r = t; l++; r--; }',
    ),
    code(
      'Write a C program to find the length of a string using ONLY a char* pointer and pointer subtraction (end - start).',
      'Advance char* p = str; while (*p != \'\\0\') p++; then print (long)(p - str).',
      'char s[] = "Pointer"; char* p = s; while (*p) p++; printf("Len = %ld\\n", (long)(p - s));',
    ),
    code(
      'Write a C program that demonstrates pointer step-size differences by printing p and p + 1 for both int* and char* pointers.',
      'Cast pointers to (void*) for %p.',
      'int a[2]; char c[2]; printf("int diff=%td char diff=%td\\n", (char*)(a+1)-(char*)a, (c+1)-c);',
    ),
    code(
      'Write a C program that prints an array in reverse order using a pointer starting at &arr[n - 1] and decrementing p--.',
      'Start int* p = &arr[n - 1]; loop while p >= arr.',
      'for (int* p = arr + n - 1; p >= arr; p--) printf("%d ", *p);',
    ),
    code(
      'Write a C program that checks for NULL before dereferencing a pointer (safe pointer pattern) and prints a fallback message if NULL.',
      'if (ptr != NULL) printf("%d", *ptr); else printf("Null pointer");',
      'int* ptr = NULL; if (ptr != NULL) printf("%d\\n", *ptr); else printf("Safe: NULL pointer\\n");',
    ),
    code(
      'Write a C program using a double pointer (int** pptr) to change the target of a single pointer ptr from variable a = 10 to variable b = 20.',
      'Assign *pptr = &b; so ptr now points to b.',
      'int a = 10, b = 20; int* ptr = &a; int** pptr = &ptr; *pptr = &b; printf("%d\\n", *ptr);',
    ),
    code(
      'Write a C program that copies one string to another using ONLY char* pointers (*dst++ = *src++).',
      'while ((*dst++ = *src++) != \'\\0\');',
      'void myStrCpy(char* dst, const char* src) { while ((*dst++ = *src++)); }',
    ),
    code(
      'Write a C program to find the maximum element in an array using pointers (int* maxPtr = arr) and print both the max value and its memory address.',
      'Compare *p > *maxPtr; if true, maxPtr = p.',
      'int* maxP = arr; for (int* p = arr + 1; p < arr + n; p++) if (*p > *maxP) maxP = p; printf("%d @ %p\\n", *maxP, (void*)maxP);',
    ),
  ],
  11: [
    code(
      'Write a C function int isPrime(int n) that returns 1 if n is prime and 0 otherwise, then use it in main() to print all primes between 1 and 50.',
      'Loop i from 2 to 50 and call if (isPrime(i)) printf("%d ", i);',
      'int isPrime(int n) { if (n<2) return 0; for (int i=2;i*i<=n;i++) if(n%i==0) return 0; return 1; }',
    ),
    code(
      'Write a C function void swap(int* a, int* b) using Pass By Reference to swap two variables in main().',
      'Use *a and *b inside swap() and pass &x, &y.',
      'void swap(int* a, int* b) { int t = *a; *a = *b; *b = t; }',
    ),
    code(
      'Write a C function that takes an integer array and its size, and returns the average as a double.',
      'Sum all elements in a loop and return (double)sum / n.',
      'double avg(int arr[], int n) { int s = 0; for (int i=0;i<n;i++) s += arr[i]; return (double)s / n; }',
    ),
    code(
      'Write a C function void minMax(int arr[], int n, int* minOut, int* maxOut) that returns BOTH min and max values using pointer parameters.',
      'Update *minOut and *maxOut inside the function.',
      'void minMax(int a[], int n, int* mn, int* mx) { *mn = *mx = a[0]; for (int i=1;i<n;i++){ if(a[i]<*mn)*mn=a[i]; if(a[i]>*mx)*mx=a[i]; } }',
    ),
    code(
      'Write a C program with function prototypes declared above main() and definitions below main() for add(), sub(), mul(), and divide().',
      'Put declarations like int add(int, int); above main().',
      'int add(int, int); int main() { printf("%d\\n", add(3,4)); return 0; } int add(int a, int b) { return a+b; }',
    ),
    code(
      'Write a C program using <math.h> to compute the hypotenuse c = sqrt(a*a + b*b) and compound interest A = P * pow(1 + r/100, t).',
      'Use sqrt() and pow() from <math.h>.',
      'double hyp = sqrt(pow(3, 2) + pow(4, 2)); printf("Hypotenuse = %.2f\\n", hyp);',
    ),
    code(
      'Write a C function that demonstrates static local variables vs normal local variables by counting how many times the function was called.',
      'static int count = 0; preserves its value across calls.',
      'void counter() { static int c = 0; c++; printf("Call #%d\\n", c); }',
    ),
    code(
      'Write a C function int powerInt(int base, int exp) without using <math.h> pow() (use a loop).',
      'Multiply result *= base exp times.',
      'int powerInt(int b, int e) { int res = 1; for (int i=0; i<e; i++) res *= b; return res; }',
    ),
    code(
      'Write a C program showing local vs global variable shadowing and explain which variable printf() prints inside each function.',
      'Declare int x = 10 globally and int x = 50 inside a function.',
      'int x = 10; void f() { int x = 50; printf("Local=%d\\n", x); } int main() { f(); printf("Global=%d\\n", x); return 0; }',
    ),
    code(
      'Write an inline function static inline int square(int x) { return x * x; } and benchmark/test it on numbers 1 to 5.',
      'Call square(i) inside a for loop in main().',
      'static inline int square(int x) { return x * x; } int main() { for(int i=1;i<=5;i++) printf("%d ", square(i)); return 0; }',
    ),
  ],
  12: [
    code(
      'Write a recursive C function int factorial(int n) and print factorials for 0 through 7.',
      'Base case: if (n <= 1) return 1; Recursive: return n * factorial(n - 1);',
      'int fact(int n) { return (n <= 1) ? 1 : n * fact(n - 1); }',
    ),
    code(
      'Write a recursive C function int fib(int n) to compute the Nth Fibonacci number, and print the first 10 Fibonacci numbers.',
      'Base case: if (n <= 1) return n; Recursive: return fib(n - 1) + fib(n - 2);',
      'int fib(int n) { if (n <= 1) return n; return fib(n - 1) + fib(n - 2); }',
    ),
    code(
      'Write a recursive C function int sumDigits(int n) that returns the sum of all digits of an integer (e.g., 482 -> 14).',
      'Base case: n == 0 returns 0; else (n % 10) + sumDigits(n / 10).',
      'int sumDigits(int n) { return (n == 0) ? 0 : (n % 10) + sumDigits(n / 10); }',
    ),
    code(
      'Write a recursive C function void printAsc(int n) that prints numbers from 1 to N in ascending order (1 2 3 ... N).',
      'Call printAsc(n - 1) BEFORE printf("%d ", n);.',
      'void printAsc(int n) { if (n <= 0) return; printAsc(n - 1); printf("%d ", n); }',
    ),
    code(
      'Write a recursive C function double powerRec(double base, int exp) to compute base^exp.',
      'Base case: exp == 0 returns 1; else base * powerRec(base, exp - 1).',
      'double powerRec(double b, int e) { return (e == 0) ? 1 : b * powerRec(b, e - 1); }',
    ),
    code(
      'Write a recursive C function int gcd(int a, int b) using Euclid\'s algorithm.',
      'Base case: b == 0 returns a; else return gcd(b, a % b).',
      'int gcd(int a, int b) { return (b == 0) ? a : gcd(b, a % b); }',
    ),
    code(
      'Write a recursive C function void reversePrint(const char* s) that prints a string in reverse without modifying it.',
      'If (*s == \'\\0\') return; call reversePrint(s + 1); then printf("%c", *s);.',
      'void revPrint(const char* s) { if (!*s) return; revPrint(s + 1); putchar(*s); }',
    ),
    code(
      'Write a recursive C function int arraySum(int arr[], int n) that returns the sum of an array.',
      'Base case: n <= 0 returns 0; else arr[n - 1] + arraySum(arr, n - 1).',
      'int arraySum(int a[], int n) { return (n <= 0) ? 0 : a[n - 1] + arraySum(a, n - 1); }',
    ),
    code(
      'Write a recursive C function int binarySearch(int arr[], int low, int high, int key) on a sorted array.',
      'Compute mid = low + (high - low) / 2; recurse left or right half.',
      'int bs(int a[], int l, int h, int k) { if(l>h) return -1; int m=l+(h-l)/2; if(a[m]==k) return m; return a[m]>k ? bs(a,l,m-1,k) : bs(a,m+1,h,k); }',
    ),
    code(
      'Write a recursive C function int isPalindromeRec(const char* s, int l, int r) that checks if a string is a palindrome.',
      'If l >= r return 1; if s[l] != s[r] return 0; else return isPalindromeRec(s, l + 1, r - 1).',
      'int isPal(const char* s, int l, int r) { if (l>=r) return 1; if (s[l]!=s[r]) return 0; return isPal(s, l+1, r-1); }',
    ),
  ],
  13: [
    code(
      'Define a struct Student with id, name, and marks. Read data for 1 student using scanf() and print it cleanly.',
      'Use strcpy() or scanf("%s", s.name) for the string field.',
      'struct Student { int id; char name[30]; float marks; };',
    ),
    code(
      'Create a typedef struct Product with name, price, and qty. Store 3 products in an array of structs and calculate the total inventory value.',
      'Sum products[i].price * products[i].qty in a loop.',
      'typedef struct { char name[30]; float price; int qty; } Product; /* sum price * qty */',
    ),
    code(
      'Write a C program with nested structs: struct Address (city, pincode) inside struct Employee (id, name, address), and print the employee\'s full details.',
      'Access city via emp.addr.city.',
      'struct Addr { char city[20]; int pin; }; struct Emp { int id; char name[20]; struct Addr addr; };',
    ),
    code(
      'Write a C function void applyDiscount(struct Product* p, float percent) that modifies a struct through a pointer using the arrow operator (->).',
      'p->price = p->price * (1 - percent / 100.0);',
      'void applyDiscount(Product* p, float pct) { p->price *= (1.0f - pct / 100.0f); }',
    ),
    code(
      'Write a C program that finds and prints the topper (highest marks) from an array of 5 Student structs.',
      'Track int topIdx = 0 and update if students[i].marks > students[topIdx].marks.',
      'int top = 0; for (int i = 1; i < 5; i++) if (s[i].marks > s[top].marks) top = i;',
    ),
    code(
      'Write a C program to add two Complex numbers (real + imag*i) using a typedef struct Complex and a function addComplex(Complex a, Complex b).',
      'Return a Complex where res.real = a.real + b.real and res.imag = a.imag + b.imag.',
      'typedef struct { double r, i; } Complex; Complex add(Complex a, Complex b) { return (Complex){a.r+b.r, a.i+b.i}; }',
    ),
    code(
      'Write a C program to demonstrate the memory size difference between a struct and a union containing (int i; float f; char str[20];) using sizeof.',
      'struct sums sizes (+ padding); union size equals the largest member (20 bytes).',
      'struct S { int i; float f; char s[20]; }; union U { int i; float f; char s[20]; }; printf("%zu vs %zu\\n", sizeof(struct S), sizeof(union U));',
    ),
    code(
      'Write a C program demonstrating struct padding: compare sizeof(struct A { char c1; int i; char c2; }) vs sizeof(struct B { int i; char c1; char c2; }).',
      'Reordering members from largest to smallest shrinks struct size from 12 to 8 bytes.',
      'struct A { char a; int i; char b; }; struct B { int i; char a; char b; }; printf("A=%zu B=%zu\\n", sizeof(struct A), sizeof(struct B));',
    ),
    code(
      'Write a C program that sorts an array of 4 Student structs by marks in descending order.',
      'Swap entire struct variables (Student tmp = s[j]; s[j] = s[j+1]; s[j+1] = tmp;).',
      'if (s[j].marks < s[j+1].marks) { Student t = s[j]; s[j] = s[j+1]; s[j+1] = t; }',
    ),
    code(
      'Write a C program that copies struct s1 into s2, updates s2.name using strcpy(), and verifies s1.name remains unchanged.',
      'Struct assignment performs a value copy of its char array.',
      'Student s1 = {1, "Aarav", 90}, s2 = s1; strcpy(s2.name, "Rohan"); printf("%s vs %s\\n", s1.name, s2.name);',
    ),
  ],
  14: [
    code(
      'Create an enum TrafficLight { RED, YELLOW, GREEN }; and write a function that takes a TrafficLight value and prints "Stop", "Ready", or "Go" using switch.',
      'Use switch (light) { case RED: ... }.',
      'enum TrafficLight { RED, YELLOW, GREEN }; switch (t) { case RED: printf("Stop"); break; ... }',
    ),
    code(
      'Create an enum HttpStatus { OK = 200, NOT_FOUND = 404, SERVER_ERROR = 500 }; and print meaningful messages for each status code.',
      'Assign explicit integer codes to enum constants.',
      'enum HttpStatus { OK = 200, NOT_FOUND = 404, SERVER_ERROR = 500 };',
    ),
    code(
      'Write a C program using typedef enum { MON = 1, TUE, WED, THU, FRI, SAT, SUN } Day; that prints whether a given day is a Weekday or Weekend.',
      'If day == SAT || day == SUN print Weekend, else Weekday.',
      'if (d == SAT || d == SUN) printf("Weekend\\n"); else printf("Weekday\\n");',
    ),
    code(
      'Write a C program with an enum Month { JAN = 1, FEB, MAR, ..., DEC } and loop from JAN to DEC to print month numbers and quarters (Q1–Q4).',
      'You can loop an enum variable: for (int m = JAN; m <= DEC; m++).',
      'for (int m = JAN; m <= DEC; m++) printf("Month %d -> Q%d\\n", m, (m - 1) / 3 + 1);',
    ),
    code(
      'Write a C program combining a typedef struct Order (id, amount, OrderStatus status) and an enum OrderStatus { PENDING, PAID, SHIPPED, DELIVERED }.',
      'Update order.status from PENDING to PAID and print its label.',
      'typedef enum { PENDING, PAID, SHIPPED } Status; typedef struct { int id; Status st; } Order;',
    ),
    code(
      'Write a C program that demonstrates auto-increment in enums: enum Role { GUEST = 10, USER, MOD = 50, ADMIN }; and prints all 4 values.',
      'USER becomes 11 and ADMIN becomes 51.',
      'enum Role { GUEST = 10, USER, MOD = 50, ADMIN }; printf("%d %d %d %d\\n", GUEST, USER, MOD, ADMIN);',
    ),
    code(
      'Write a C program that uses an enum MenuOption { ADD = 1, SUBTRACT, MULTIPLY, EXIT } inside a do/while menu loop.',
      'Read int choice; switch (choice) on enum constants.',
      'enum Menu { ADD = 1, SUB, MUL, EXIT }; /* switch(choice) */',
    ),
    code(
      'Write a C program that maps an enum ErrorCode { ERR_NONE = 0, ERR_FILE, ERR_NET, ERR_AUTH } to human-readable strings using a helper function const char* errorText(ErrorCode e).',
      'Return string literals from each switch case.',
      'const char* errorText(ErrorCode e) { switch(e) { case ERR_NONE: return "OK"; default: return "Error"; } }',
    ),
    code(
      'Write a C program using enum PermissionFlags { READ = 1, WRITE = 2, EXEC = 4 } with bitwise OR (READ | WRITE) to check permissions.',
      'Combine flags with | and test with (perms & WRITE).',
      'int p = READ | WRITE; if (p & WRITE) printf("Write allowed\\n");',
    ),
    code(
      'Write a C state-machine program for a GameCharacter using enum State { IDLE, RUNNING, JUMPING, GAME_OVER } and transition states step-by-step.',
      'Store State current = IDLE; and update current based on input events.',
      'typedef enum { IDLE, RUNNING, JUMPING, GAME_OVER } State; State s = IDLE; s = RUNNING;',
    ),
  ],
}
