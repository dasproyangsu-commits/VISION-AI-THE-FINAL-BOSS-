/*
  VISION AI - THE FINAL BOSS
  ADVANCED ULTRASONIC SENSOR SYSTEM

  Board: Arduino UNO
  Sensors: 3 x HC-SR04
  Baud Rate: 9600
*/

#define LEFT_TRIG 2
#define LEFT_ECHO 3
#define CENTER_TRIG 4
#define CENTER_ECHO 5
#define RIGHT_TRIG 6
#define RIGHT_ECHO 7
#define BAUD_RATE 9600
#define CENTER_OFFSET 8.7
#define MAX_DISTANCE 300
#define MIN_DISTANCE 2
#define TIMEOUT_US 18000
#define SENSOR_INTERVAL 60
#define FILTER_SIZE 3

struct SensorFilter {
  float values[FILTER_SIZE];
  byte index = 0;
  byte count = 0;
};

SensorFilter leftFilter;
SensorFilter centerFilter;
SensorFilter rightFilter;

float measureDistance(byte trigPin, byte echoPin) {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(3);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  unsigned long duration = pulseIn(echoPin, HIGH, TIMEOUT_US);
  if (duration == 0) return -1;

  float distance = duration * 0.0343 / 2.0;
  if (distance < MIN_DISTANCE || distance > MAX_DISTANCE) return -1;
  return distance;
}

float filterReading(SensorFilter &filter, float reading) {
  if (reading < 0) return -1;

  filter.values[filter.index] = reading;
  filter.index = (filter.index + 1) % FILTER_SIZE;
  if (filter.count < FILTER_SIZE) filter.count++;

  float temp[FILTER_SIZE];
  for (byte i = 0; i < filter.count; i++) temp[i] = filter.values[i];

  for (byte i = 0; i < filter.count - 1; i++) {
    for (byte j = i + 1; j < filter.count; j++) {
      if (temp[i] > temp[j]) {
        float swap = temp[i];
        temp[i] = temp[j];
        temp[j] = swap;
      }
    }
  }
  return temp[filter.count / 2];
}

float readSensor(byte trigPin, byte echoPin, SensorFilter &filter) {
  float raw = measureDistance(trigPin, echoPin);
  return filterReading(filter, raw);
}

void printDistance(float distance) {
  if (distance < 0) Serial.print("NO_OBJECT_AVAILABLE");
  else Serial.print((int)(distance + 0.5));
}

void setup() {
  Serial.begin(BAUD_RATE);
  pinMode(LEFT_TRIG, OUTPUT);
  pinMode(LEFT_ECHO, INPUT);
  pinMode(CENTER_TRIG, OUTPUT);
  pinMode(CENTER_ECHO, INPUT);
  pinMode(RIGHT_TRIG, OUTPUT);
  pinMode(RIGHT_ECHO, INPUT);

  digitalWrite(LEFT_TRIG, LOW);
  digitalWrite(CENTER_TRIG, LOW);
  digitalWrite(RIGHT_TRIG, LOW);
  delay(500);
}

void loop() {
  unsigned long start = millis();
  float left = readSensor(LEFT_TRIG, LEFT_ECHO, leftFilter);
  while (millis() - start < SENSOR_INTERVAL) {}

  start = millis();
  float center = readSensor(CENTER_TRIG, CENTER_ECHO, centerFilter);
  while (millis() - start < SENSOR_INTERVAL) {}

  start = millis();
  float right = readSensor(RIGHT_TRIG, RIGHT_ECHO, rightFilter);

  if (center >= 0) {
    center = center - CENTER_OFFSET;
    if (center < 0) center = 0;
  }

  Serial.print("L:");
  printDistance(left);
  Serial.print(",C:");
  printDistance(center);
  Serial.print(",R:");
  printDistance(right);
  Serial.println();

  delay(10);
}
