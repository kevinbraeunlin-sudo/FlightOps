// Provisional external reference dimensions, not a native movement or dispatch profile.
const rows=[
  [
    "a220-100",
    35,
    35.1,
    "https://www.aircraft.airbus.com/en/aircraft/a220/a220-100",
    {}
  ],
  [
    "a319neo",
    33.84,
    35.8,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A19N",
    {}
  ],
  [
    "a321lr",
    44.51,
    35.8,
    "https://www.aircraft.airbus.com/en/aircraft/a320-family/a321neo",
    {
      "mtowKg": 97000,
      "rangeNm": 4000,
      "maxPassengers": 244
    }
  ],
  [
    "a321xlr",
    44.51,
    35.8,
    "https://www.aircraft.airbus.com/en/aircraft/a320-family/a321xlr",
    {
      "mtowKg": 101500,
      "rangeNm": 4700,
      "maxPassengers": 244
    }
  ],
  [
    "a340-200",
    59.42,
    60.3,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 275000
    }
  ],
  [
    "a340-300",
    63.69,
    60.3,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 276500
    }
  ],
  [
    "a340-500",
    67.93,
    63.45,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 380000
    }
  ],
  [
    "a340-600",
    75.36,
    63.45,
    "https://planesizes.com/families/airbus-a340/",
    {
      "mtowKg": 380000
    }
  ],
  [
    "a300b2",
    53.61,
    44.83,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a300b4",
    53.61,
    44.84,
    "https://www.howmany.travel/pages/airplane_models/airbus-a300.php",
    {}
  ],
  [
    "a300-600",
    54.08,
    44.85,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a300-600r",
    54.08,
    44.84,
    "https://www.howmany.travel/pages/airplane_models/airbus-a300.php",
    {}
  ],
  [
    "a310-200",
    46.66,
    43.9,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A310",
    {}
  ],
  [
    "a310-300",
    46.66,
    43.9,
    "https://planesizes.com/families/airbus-a300/",
    {}
  ],
  [
    "a320-100",
    37.57,
    34.1,
    "https://learningzone.eurocontrol.int/Ilp/Customs/ATCPFDB/details.aspx?ICAO=A320",
    {}
  ]
];
// Certified/reference weight sets: all structural limits from the same published variant.
const officialWeights={
 "a220-100":{mtowKg:63700,mlwKg:54700,structuralMzfwKg:52600,maxRampWeightKg:64200,fuelCapacityL:21805,maxPassengers:135,rangeNm:3600,weightSource:"https://www.aircraft.airbus.com/en/aircraft/a220/a220-100"},
 "a321lr":{mtowKg:97000,mlwKg:79200,structuralMzfwKg:75600,maxRampWeightKg:97400,fuelCapacityL:32940,weightVariant:"WV072",weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-06/AC_A321_0624.pdf"},
 "a321xlr":{mtowKg:101000,mlwKg:79200,structuralMzfwKg:75600,maxRampWeightKg:101400,weightVariant:"WV100 (June 2024); newer 101.5t marketing figure not mixed with this set",weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-06/AC_A321_0624.pdf"},
 "a340-300":{mtowKg:275000,mlwKg:192000,structuralMzfwKg:180000,maxRampWeightKg:275900,weightVariant:"WV024",weightSource:"https://www.airbus.com/sites/default/files/2022-08/Airbus-Commercial-Aircraft-AC-A340-200-300.pdf"},
 "a340-600":{mtowKg:380000,mlwKg:265000,structuralMzfwKg:251000,maxRampWeightKg:381200,weightVariant:"WV101",weightSource:"https://aircraft.airbus.com/sites/g/files/jlcbta126/files/2024-11/AC_A340-500_600_1124.pdf"},
 "a310-300":{mtowKg:164000,mlwKg:124000,structuralMzfwKg:116500,maxRampWeightKg:164900,weightVariant:"WV013",weightSource:"https://www.aircraft.airbus.com/sites/default/files/2023-02/Airbus-Commercial-Aircraft-AC-A310-Dec-2009.pdf"}
};
export const AIRBUS_REFERENCE_PROFILES=Object.freeze(Object.fromEntries(rows.map(([id,lengthM,wingspanM,geometrySource,fields])=>[id,Object.freeze({lengthM,wingspanM,geometrySource,dimensionStatus:"provisional-reference",weightSource:fields.mtowKg?geometrySource:null,performanceSource:fields.rangeNm?geometrySource:null,...fields,...(officialWeights[id]||{})})])));
