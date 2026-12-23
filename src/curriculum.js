// Illustrative starter study backlog. It does not represent all FAA requirements,
// a training syllabus, eligibility determination or instructor sign-off.
export const seedTasks = () => [
  ['orientation','Set up ground school and training materials','Setup',45,[]],
  ['aero','Principles of flight and aircraft controls','Aerodynamics',120,['orientation']],
  ['weather','Weather reports and forecasting concepts','Weather',135,['orientation']],
  ['airspace','Airspace and chart symbols','Navigation',120,['orientation']],
  ['systems','Aircraft systems and instruments','Aircraft',90,['aero']],
  ['comms','Radio communication fundamentals','Communications',90,['airspace']],
  ['performance','Aircraft performance concepts','Aircraft',90,['aero']],
  ['nav','Navigation and flight planning concepts','Navigation',135,['airspace','weather']],
  ['human','Human factors and decision-making','Human factors',90,['orientation']],
  ['regs','Regulations and airport operations','Regulations',105,['orientation']],
  ['review','Review weak topics and practice questions','Review',120,['systems','comms','performance','nav','human','regs']],
].map(([id,title,category,minutes,after],order)=>({id,title,category,minutes,done:0,after,order,priority:0,due:''}))
export const categories=['Setup','Aerodynamics','Weather','Navigation','Aircraft','Communications','Human factors','Regulations','Review','Other']
