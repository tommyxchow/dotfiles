// Gives GitHub's Mac a screen like a MacBook's, 1512 by 982 points at twice the pixels, and makes it the main one. Its own is small and
// has one pixel a point. mac-window.sh starts it, and the screen is there for as long as this runs.
// CGVirtualDisplay isn't in Apple's docs, so each part is asked for by name, and it says so and stops where that's gone.
#import <AppKit/AppKit.h>

@protocol Mode
- (id)initWithWidth:(unsigned)width height:(unsigned)height refreshRate:(double)rate;
@end
@protocol Display
- (id)initWithDescriptor:(id)descriptor;
- (BOOL)applySettings:(id)settings;
@property(readonly) CGDirectDisplayID displayID;
@end

static const unsigned WIDE = 1512, TALL = 982;

static void list(CGDirectDisplayID display) {
  CGRect at = CGDisplayBounds(display);
  CGDisplayModeRef mode = CGDisplayCopyDisplayMode(display);
  printf("screen %u: %.0fx%.0f at %.0f,%.0f, %zux%zu pixels%s\n", display, at.size.width, at.size.height, at.origin.x,
         at.origin.y, CGDisplayModeGetPixelWidth(mode), CGDisplayModeGetPixelHeight(mode),
         CGDisplayIsMain(display) ? ", main" : "");
  CGDisplayModeRelease(mode);
}

int main(void) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IOLBF, 0);
    CGDirectDisplayID own = CGMainDisplayID();
    list(own);
    @try {
      id descriptor = [NSClassFromString(@"CGVirtualDisplayDescriptor") new];
      [descriptor setValue:dispatch_get_main_queue() forKey:@"queue"];
      [descriptor setValue:@"MacBook" forKey:@"name"];
      [descriptor setValue:@(WIDE * 2) forKey:@"maxPixelsWide"];
      [descriptor setValue:@(TALL * 2) forKey:@"maxPixelsHigh"];
      [descriptor setValue:[NSValue valueWithSize:NSMakeSize(302, 196)] forKey:@"sizeInMillimeters"];
      [descriptor setValue:@1 forKey:@"productID"];
      [descriptor setValue:@1 forKey:@"vendorID"];
      [descriptor setValue:@1 forKey:@"serialNum"];
      id<Display> display = [(id<Display>)[NSClassFromString(@"CGVirtualDisplay") alloc] initWithDescriptor:descriptor];
      id settings = [NSClassFromString(@"CGVirtualDisplaySettings") new];
      [settings setValue:@1 forKey:@"hiDPI"];
      id mode = [(id<Mode>)[NSClassFromString(@"CGVirtualDisplayMode") alloc] initWithWidth:WIDE height:TALL refreshRate:60];
      [settings setValue:@[ mode ] forKey:@"modes"];
      if (!display || ![display applySettings:settings]) {
        puts("no second screen: macOS refused it");
        return 1;
      }
      CGDirectDisplayID made = display.displayID;
      for (int left = 50; !CGDisplayIsActive(made) && left; left--)
        [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
      // The main screen is the one at 0,0.
      CGDisplayConfigRef config;
      CGBeginDisplayConfiguration(&config);
      CGConfigureDisplayOrigin(config, made, 0, 0);
      CGConfigureDisplayOrigin(config, own, WIDE, 0);
      CGError error = CGCompleteDisplayConfiguration(config, kCGConfigureForSession);
      [NSRunLoop.mainRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:1]];
      list(own);
      list(made);
      if (error || !CGDisplayIsMain(made)) {
        printf("no second screen: it's there, but not the main one (%d)\n", error);
        return 1;
      }
      puts("ready");
      [NSRunLoop.mainRunLoop run];
    } @catch (NSException *problem) {
      printf("no second screen: %s\n", problem.reason.UTF8String);
      return 1;
    }
  }
}
